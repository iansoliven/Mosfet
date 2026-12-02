from pathlib import Path
root = Path(__file__).parent / "working"

def edit(file, pairs):
    path = root / file
    text = path.read_text("utf-8")
    for old, new in pairs:
        assert text.count(old)==1, (file, old[:110], text.count(old))
        text = text.replace(old,new)
    path.write_text(text,encoding="utf-8")

edit("dc.js", [
 ('<div class="probe-body" id="probe-info"></div></section>', '''<div class="probe-body" id="probe-info"></div><div class="bench-toolrow">${btn("Save probes","save-probes","pin","softbtn")}${btn("Recall probes","recall-probes",null,"softbtn",'id="recall-probes"')}</div></section>'''),
 ('<div class="context-body" id="dc-context"></div></section>', '''<div class="context-body" id="dc-context"></div>${U.isPower(id)?`<div class="bench-toolrow">${btn("Blocking-field reference","field-blocking","field","softbtn")}${btn("Drift-current reference","field-transport","carrier","softbtn")}</div>`:id==="bcd"?`<div class="bench-toolrow">${btn("Explore bulk substrate coupling","bcd-coupling","circuit","softbtn")}</div>`:U.isCore(id)?`<div class="bench-toolrow">${btn("Equilibrium p–n junction","field-junction","field","softbtn")}</div>`:""}</section>'''),
 ('Numerical profiles apply beneath the gate within the model range.', 'Profiles use an ideal Si/SiO₂ stack under the gate, the gate-voltage boundary and a charge-neutral bulk. Channel contacts set the quasi-Fermi boundary from source to drain. The depth plot spans the oxide to 280 nm into Si. Junction injection and the post-pinch-off region lie outside this solution.'),
 ('DC terminal readings use a shared illustrative power-channel and body-diode model.', 'DC readings use a shared illustrative channel and body diode. The field references document their own geometry, boundary conditions, mesh and supported measurements.'),
])
edit("workbench-ui.js",[('const bases={vg:2.4,vd:.6','const bases={vg:3,vd:.1')])
edit("index.html",[
 ('<button data-nav="ate">ATE measurements</button></nav>', '<button data-nav="ate">ATE measurements</button><button data-nav="fields">Field references</button></nav>'),
 ('<div id="toast"', '''<dialog id="bcd-dialog" aria-labelledby="bcd-dialog-title"><div class="dialog-head"><h2 id="bcd-dialog-title">Bulk BCD substrate coupling</h2><button type="button" class="btn" data-act="closecoupling">Close</button></div><div id="bcd-coupling-host" data-independent></div></dialog>
<div id="toast"'''),
 ('<script src="station.js"></script>', '''<script src="topology-view.js"></script><script src="field-reference.js"></script><script src="junction-reference.js"></script><script src="recovery-reference.js"></script><script src="bcd-coupling.js"></script><script src="measurement-inspector.js"></script><script src="ate-review.js"></script><script src="station.js"></script>'''),
])
edit("silicon-view.js",[
 ('<span class="legend-spacer">Geometry magnified</span>', '''${!layout&&core&&layer==="potential"?`<span class="color-legend"><i></i>${fmt(-(c.colorRange||1),2)} to +${fmt(c.colorRange||1,2)} V vs source</span>`:""}${!layout&&core&&layer==="field"?'<span>Length varies with log |E|. Probe for kV/cm.</span>':""}<span class="legend-spacer">Geometry magnified</span>'''),
])
