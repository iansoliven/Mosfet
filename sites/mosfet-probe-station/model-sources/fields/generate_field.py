"""Build the self-contained Probe Station field cases. Requires Python 3 and NumPy.

The output stores one linear Poisson/transport basis per discrete geometry.
Fields at every listed voltage anchor use those exact linear boundary responses.
Run from any working directory: python generate_field.py
"""
from pathlib import Path
import argparse
import base64
import json
import numpy as np

HERE = Path(__file__).resolve().parent
Q = 1.602176634e-19
EPS = 11.7 * 8.8541878128e-12
DOPING_CM = 4e15
MOBILITY_CM = 1200.0
SIGMA_CM = Q * DOPING_CM * MOBILITY_CM
PITCH = 3.2  # micrometers, one full periodic cell
HEIGHT = 6.4
MESH = 64  # cells per full pitch; solve half of the mirror-symmetric cell
PILLARS = [0.375, 0.5, 0.625]
APERTURES = [0.25, 0.5, 1.0]


def coordinates(resolution):
    h = PITCH / resolution
    x = (np.arange(resolution // 2) + 0.5) * h
    z = (np.arange(2 * resolution) + 0.5) * h
    return h, x, z


def poisson_series(x, z, fraction, modes=512):
    """V, Ex, Ez for grounded end planes, x=0 at center of the p pillar.

    -laplacian(phi)=q*(ND+-NA-)/epsilon. The forcing is +1 in the
    n pillar, -1 in the p pillar. The homogeneous bias solution is VD*z/H.
    x and z are in um; electric field components are in V/um.
    """
    shape = (len(z), len(x))
    rho_eps = Q * DOPING_CM * 1e6 / EPS * 1e-12
    mean = rho_eps * (1 - 2 * fraction)
    potential = np.broadcast_to((mean * z * (HEIGHT - z) / 2)[:, None], shape).copy()
    ex = np.zeros(shape)
    ez = np.broadcast_to((mean * (z - HEIGHT / 2))[:, None], shape).copy()
    for m in range(1, modes + 1):
        k = 2 * np.pi * m / PITCH
        amplitude = -4 * rho_eps * np.sin(np.pi * m * fraction) / (np.pi * m)
        lower, upper = np.exp(-k * z), np.exp(-k * (HEIGHT - z))
        denom = 1 + np.exp(-k * HEIGHT)
        vertical = 1 - (lower + upper) / denom
        harmonic = np.cos(k * x)
        potential += (amplitude / k**2) * np.outer(vertical, harmonic)
        ex += (amplitude / k) * np.outer(vertical, np.sin(k * x))
        ez += (amplitude / k) * np.outer((upper - lower) / denom, harmonic)
    return [potential, ex, ez]


def finite_volume(resolution, aperture=1.0, rho_fraction=None):
    """Cell-centered finite-volume discretization of -laplacian(phi)=rho/eps.

    Both vertical symmetry planes reflect flux. The bottom is Dirichlet.
    Top cells inside the opening have a grounded half-cell contact. Remaining
    top cells are insulating. Internal face fluxes sum to zero at each cell.
    Conjugate gradient solves the symmetric positive-definite network.
    """
    h, x, z = coordinates(resolution)
    nx, nz = len(x), len(z)
    opening = x < 0.5 * PITCH * aperture
    boundary = np.zeros((nz, nx))
    boundary[0, opening] = 2.0
    boundary[-1] = 2.0
    bottom = 1.0 if rho_fraction is None else 0.0
    rhs = np.zeros_like(boundary)
    rhs[-1] = 2 * bottom
    if rho_fraction is not None:
        rho_eps = Q * DOPING_CM * 1e6 / EPS * 1e-12
        rhs += (h * h * rho_eps) * np.where(x < PITCH * rho_fraction / 2, -1, 1)

    def apply(v):
        result = boundary * v
        flux_x = v[:, :-1] - v[:, 1:]
        result[:, :-1] += flux_x
        result[:, 1:] -= flux_x
        flux_z = v[:-1] - v[1:]
        result[:-1] += flux_z
        result[1:] -= flux_z
        return result

    v = np.broadcast_to((bottom * z / HEIGHT)[:, None], (nz, nx)).copy()
    residual = rhs - apply(v)
    direction = residual.copy()
    rr = np.sum(residual * residual)
    for _ in range(12 * nz):
        if rr < 1e-23:
            break
        ad = apply(direction)
        alpha = rr / np.sum(direction * ad)
        v += alpha * direction
        residual -= alpha * ad
        next_rr = np.sum(residual * residual)
        direction = residual + (next_rr / rr) * direction
        rr = next_rr
    assert np.max(np.abs(apply(v) - rhs)) < 2e-10
    x_faces = np.zeros((nz, nx + 1))
    x_faces[:, 1:-1] = -(v[:, 1:] - v[:, :-1]) / h
    z_faces = np.empty((nz + 1, nx))
    z_faces[0] = np.where(opening, -2 * v[0] / h, 0)
    z_faces[-1] = -2 * (bottom - v[-1]) / h
    z_faces[1:-1] = -(v[1:] - v[:-1]) / h
    return [v, (x_faces[:, :-1] + x_faces[:, 1:]) / 2,
            (z_faces[:-1] + z_faces[1:]) / 2], z_faces.mean(axis=1)


def compress(field):
    lo, hi = field.min(), field.max()
    span = hi - lo
    if span < 1e-11:
        return [float((lo + hi) / 2), 0, ""]
    packed = np.rint((field - lo) * 65535 / span).astype('<u2')
    decoded = lo + span * packed.astype(float) / 65535
    assert np.max(np.abs(decoded - field)) <= span / 131070 * 1.000001
    return [float(lo), float(span), base64.b64encode(packed.tobytes()).decode('ascii')]


def build(output):
    h, x, z = coordinates(MESH)
    cases = {'blocking': [], 'transport': []}
    metrics = {}
    max_potential_diff, max_series_diff = 0.0, 0.0
    for fraction in PILLARS:
        field = poisson_series(x, z, fraction)
        independent, _ = finite_volume(MESH, rho_fraction=fraction)
        difference = np.max(np.abs(field[0] - independent[0]))
        tighter = poisson_series(x, z, fraction, 1024)
        series_diff = max(np.max(np.abs(a-b)) for a, b in zip(field[1:], tighter[1:]))
        max_potential_diff = max(max_potential_diff, difference)
        max_series_diff = max(max_series_diff, series_diff)
        assert difference < 0.02 and series_diff < 2e-5
        # Grounded frame, analytic normal-flux balance over periodic cross-section.
        ends, _, e_ends = poisson_series(x, np.array([0, HEIGHT]), fraction)
        assert np.max(np.abs(ends)) < 1e-12
        rho_eps = Q * DOPING_CM * 1e6 / EPS * 1e-12
        assert np.abs(e_ends[-1].mean()-e_ends[0].mean() -
                      rho_eps*(1-2*fraction)*HEIGHT) < 5e-6
        cases['blocking'].append({'fraction': fraction, 'maps': [compress(a) for a in field]})
    metrics['poissonV'] = max_potential_diff
    metrics['seriesE'] = max_series_diff
    rho_eps = Q * DOPING_CM * 1e6 / EPS * 1e-12
    anchors = [48., 60., 72.]
    fronts = []
    conventional_error = 0.
    for volts in anchors:
        width = np.sqrt(2*volts/rho_eps)
        assert width < HEIGHT
        fronts.append(width)
        # Independent 1-D cell-centered Poisson system. Use the fraction of
        # each control volume inside the depletion front for its volume charge.
        count = len(z)
        matrix = 2*np.eye(count) - np.eye(count,k=1) - np.eye(count,k=-1)
        matrix[0,0] += 1
        matrix[-1,-1] += 1
        rhs = rho_eps*h*h*np.clip((width-(z-h/2))/h,0,1)
        rhs[-1] += 2*volts
        solved = np.linalg.solve(matrix,rhs)
        ideal = volts - 0.5*rho_eps*np.maximum(width-z,0)**2
        conventional_error = max(conventional_error,np.max(np.abs(solved-ideal)))
    assert conventional_error < 0.01
    metrics['conventionalV'] = conventional_error
    cases['blocking'].append({'fraction':0,'conventional':True,'rhoEps':rho_eps,
                              'fronts':fronts,'maps':[]})
    flux_mismatch, max_mesh_change = 0., 0.
    for aperture in APERTURES:
        field, flux = finite_volume(MESH, aperture)
        _, fine_flux = finite_volume(2 * MESH, aperture)
        conservation = np.max(np.abs(flux - flux.mean())) / abs(flux.mean())
        mesh_change = abs(flux.mean() / fine_flux.mean() - 1)
        flux_mismatch = max(flux_mismatch, conservation)
        max_mesh_change = max(max_mesh_change, mesh_change)
        assert conservation < 1e-8 and mesh_change < 0.015
        if aperture == 1:
            assert np.max(np.abs(field[0] - (z / HEIGHT)[:, None])) < 1e-11
            assert abs(flux.mean() + 1 / HEIGHT) < 1e-11
        # Current density in A/cm² for 1 V across the fixture.
        cases['transport'].append({'fraction': aperture, 'maps': [compress(a) for a in field],
                                   'conductance': float(-flux.mean() * SIGMA_CM * 1e4)})
    metrics['transportMesh'] = max_mesh_change
    metrics['transportBalance'] = flux_mismatch
    reference = dict(nx=len(x), nz=len(z), step=h, pitch=PITCH, depth=HEIGHT,
                     doping=DOPING_CM, mobility=MOBILITY_CM, sigma=SIGMA_CM,
                     metrics=metrics, cases=cases)
    template = (HERE / 'field-ui.js').read_text(encoding='utf-8')
    assert template.count('__REFERENCE_TABLES__') == 1
    packed = json.dumps(reference, separators=(',', ':'), allow_nan=False)
    for placeholder, source in [('__FIELD_CSS__','field-panel.css'),('__FIELD_PANEL__','field-panel.html')]:
        assert template.count(placeholder) == 1
        template = template.replace(placeholder, json.dumps((HERE / source).read_text(encoding='utf-8'),
                                                             ensure_ascii=False))
    output.write_text(template.replace('__REFERENCE_TABLES__', packed),
                                              encoding='utf-8', newline='\n')
    print(json.dumps(metrics, indent=2))
    print('A/cm² per volt:', [g['conductance'] for g in cases['transport']])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', nargs='?', type=Path, default=HERE.parents[1] / 'dist' / 'field-reference.js')
    build(parser.parse_args().output)
