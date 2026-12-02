/* Each step is a complete preset for its experiment. atFraction is measured
   from the beginning of one switching period. phaseMatch uses the sample state. */
(function (root) {
  "use strict";

  const planar = {vg:3,vd:0,vb:0,temp:25,length:2,width:20,tox:12,doping:16.5};
  const cell = {vg:6,vd:0.2,vb:0,temp:25,variant:0.5,slice:0.5};
  const blocking = {...cell,vg:0,vd:18};
  const pwm = {gate:8,rg:12,bus:24,load:5,dead:150,freq:300,duty:45,temp:25,initial:"settled"};
  const inverter = {input:0,supply:3.3,temp:25,cap:15,edge:12,direction:"rise",time:null};
  const protectedSwitch = {supply:5,bus:12,load:1,temp:40,trip:90,enable:true,block:"die"};

  function station(title,text,device,layer,plot,params) {
    return {title,text,tab:"station",device,layer,plot,params};
  }
  function scope(title,text,fixture,params,phaseMatch,atFraction) {
    return {title,text,tab:"switching",device:"trench",fixture,params,phaseMatch,atFraction};
  }
  function measurement(title,text,test,params) {
    return {title,text,tab:"ate",device:test==="threshold"?"nmos":"trench",test,params};
  }

  const lessons = [
    {id:"channel",title:"A channel with zero current",icon:"activity",
      summary:"Separate channel formation, lateral transport, and pinch-off by changing one terminal bias at a time.",
      steps:[
        station("Form a channel at zero drain bias",
          "The gate is at 3 V and both channel contacts are at 0 V. Locate the inversion layer, then read ID. The surface contains electrons even though the net lateral current is zero.",
          "nmos","carriers","output",{...planar}),
        station("Give the electrons a direction",
          "Apply 100 mV to the drain. Inspect the lateral field near the surface, then switch to carriers. Electrons travel toward the drain while conventional current enters the drain terminal.",
          "nmos","field","output",{...planar,vd:0.1}),
        station("Compare charge at the two ends",
          "With the drain at 1 V, the source end has about 2 V of gate overdrive and the drain end has about 1 V. Put probe A near the source and B near the drain. Keep them in place for the next two steps.",
          "nmos","carriers","output",{...planar,vd:1}),
        station("Reach the saturation knee",
          "At 2 V the drain-end gate-to-channel voltage reaches the 1 V threshold. Inspect the channel where it meets the drain, and locate the knee on the output curve.",
          "nmos","carriers","output",{...planar,vd:2}),
        station("Carry current past pinch-off",
          "At 2.5 V, compare inversion near both ends. Electrons cross the high-field end region and reach the drain. Pin this state, then enable Channel-length modulation to measure the change in output slope.",
          "nmos","carriers","output",{...planar,vd:2.5}),
        station("Mirror the experiment in PMOS",
          "The source and body stay at 0 V. A negative gate creates a hole channel, and a small negative drain bias draws holes toward the drain. Read the sign of ID with current into D defined positive.",
          "pmos","carriers","output",{...planar,vg:-3,vd:-0.1})
      ]},
    {id:"gate-field",title:"Probe the gate field",icon:"layers",
      summary:"Follow charge and potential down through a MOS capacitor, then compare its low- and high-frequency response.",
      steps:[
        station("Accumulate holes at the interface",
          "The p-type MOS capacitor begins at −1.5 V. Inspect the silicon immediately beneath the oxide and then deeper in the body. The excess holes are concentrated near the interface.",
          "moscap","carriers","profile",{...planar,vg:-1.5}),
        station("Expose the fixed acceptor charge",
          "Raise the gate to +0.35 V. Holes recede, exposing negatively charged acceptors. Follow the potential down the depth profile. The electric field weakens as the silicon approaches neutral bulk.",
          "moscap","field","profile",{...planar,vg:0.35}),
        station("Compare fast and slow C–V",
          "At +2 V the DC surface is inverted. Select each frequency at the same gate voltage and read the capacitance. Minority charge follows a slow perturbation and cannot replenish during one high-frequency cycle.",
          "moscap","potential","cv",{...planar,vg:2}),
        station("Measure the accumulation capacitance",
          "At −1.5 V, read the quasistatic capacitance in µF/cm². Pin this 12 nm oxide as a reference to overlay its C–V curve in the next step.",
          "moscap","structure","cv",{...planar,vg:-1.5}),
        station("Halve the oxide thickness",
          "At the same bias, the oxide is now 6 nm thick. Compare the measured capacitance with the pinned 12 nm curve. Cox doubles. The measured capacitance also includes the semiconductor response in series.",
          "moscap","structure","cv",{...planar,vg:-1.5,tox:6}),
        {...station("Place a vertical cut in the capacitor",
          "Return to the original oxide and inspect the energy bands at +2 V. Move the probe laterally under the gate. The next step keeps this cut at the same fraction of gate length and the same depth.",
          "moscap","potential","profile",{...planar,vg:2}),metric:"band"},
        {...station("Attach source and drain contacts",
          "The four-terminal NMOS now has source and drain at 0 V. Read the bands on the same cut. Its contacts can supply inversion electrons, and equal contact voltages give zero net drain current.",
          "nmos","potential","profile",{...planar,vg:2}),metric:"band"}
      ]},
    {id:"body-effect",title:"Measure body effect and weak inversion",icon:"curve",
      summary:"Recover the same current after changing body bias, then inspect subthreshold conduction in both polarities.",
      steps:[
        {...station("Read a reference drain current",
          "Hold the drain at 100 mV and the body at 0 V. Read ID at a gate bias of 3 V. The next steps overlay this transfer curve and mark the operating point on the active curve.",
          "nmos","current","transfer",{...planar,vg:3,vd:.1}),log:false},
        {...station("Reverse bias the body",
          "Lower the body to −1 V. At the same gate bias the threshold increases and drain current falls. Compare the horizontal positions of the two transfer curves at the reference current.",
          "nmos","carriers","transfer",{...planar,vg:3,vd:.1,vb:-1}),log:false,compareWith:{...planar,vg:3,vd:.1}},
        {...station("Recover the original current",
          "At VBS = −1 V, the gate now reads about 3.16 V. Compare the live drain current against the reference reading below the plot. Their difference in required gate voltage measures the body effect.",
          "nmos","carriers","transfer",{...planar,vg:3,vd:.1,vb:-1}),log:false,compareWith:{...planar,vg:3,vd:.1},matchCurrent:true},
        {...station("Follow the subthreshold current",
          "On a logarithmic transfer curve, small changes in gate bias produce large current ratios. The weak-inversion current arises from carrier diffusion. Move the gate down from 0.75 V.",
          "nmos","carriers","transfer",{...planar,vg:.75,vd:.1}),log:true},
        {...station("Mirror the weak-inversion bias",
          "In PMOS the gate and drain voltages reverse and holes carry channel current. The logarithmic plot shows its magnitude. The signed ID readout gives the current direction at the drain.",
          "pmos","carriers","transfer",{...planar,vg:-.75,vd:-.1}),log:true}
      ]},
    {id:"power-paths",title:"Follow four power-cell paths",icon:"layers",
      summary:"Keep gate and drain bias fixed while changing the location of the channel and the drain contact.",
      steps:[
        station("Turn beneath a planar gate",
          "Start at either n+ source in the planar VDMOS cell. Follow electrons horizontally under the gate, through the neck between the p-bodies, and down toward the backside drain.",
          "vdmos","carriers","output",{...cell}),
        station("Follow a sloped groove wall",
          "In VMOS, find where the V-shaped wall crosses the p-body. That portion of the wall hosts the gated channel. Follow the path out of the body and into the drift layer.",
          "vmos","carriers","output",{...cell}),
        station("Find the sidewall channel",
          "In the trench cell, the channel follows the nearly vertical gate sidewall where it borders the p-body. Move the probe below that boundary. The gate continues downward into the drift region.",
          "trench","carriers","output",{...cell}),
        station("Bring the drain to the top",
          "In LDMOS, locate both source and drain on the top surface. Trace the channel into the lateral drift region. Compare the distance beneath the field plate with the short gated channel inside the p-body.",
          "ldmos","carriers","output",{...cell})
      ]},
    {id:"blocking",title:"Shape the blocking field",icon:"field",
      summary:"Compare a source-connected trench shield with the alternating doped pillars of a superjunction.",
      steps:[
        station("Block voltage with a trench cell",
          "Ground the gate and apply +18 V to the drain. Identify the body–drift junction and inspect the field near the trench floor. The overlay shows the geometry of the blocking field qualitatively.",
          "trench","field","output",{...blocking}),
        station("Ground the lower shield",
          "Keep the same terminal biases. The upper electrode controls the channel while the lower electrode is tied to the source. Compare the field between the drift region and the two electrodes.",
          "shield","field","output",{...blocking,variant:0.73}),
        station("Inspect opposite pillar charges",
          "Find a p pillar and its n-type neighbor in the superjunction drift region. Under blocking bias, depletion extends laterally across their junction. Inspect how the potential contours pass through the cell.",
          "superjunction","potential","output",{...blocking}),
        station("Change p-pillar width",
          "Widen the p pillar at the same drain bias. Its integrated acceptor charge changes for a fixed doping concentration. Compare the geometry and the field pattern with the preceding state. A breakdown voltage requires a quantitative device solution.",
          "superjunction","field","output",{...blocking,variant:0.92})
      ]},
    {id:"switch-cycle",title:"Inspect a switching cycle",icon:"scope",
      summary:"Distinguish body-diode freewheeling, reverse channel conduction, and the Miller interval on a shared timebase.",
      steps:[
        scope("Freeze the high-to-low dead time",
          "The high-side switch has opened and the inductor current is positive. Inspect the low-side DUT with its gate discharged. The diode carries current from source to drain, so low-side ID reads negative.",
          "buck",{...pwm},"High-to-low dead time",0.517),
        scope("Hand the current to the channel",
          "The low-side gate is now enhanced. Its reverse channel carries most of the freewheel current at a smaller source-to-drain drop. Compare ID and the diode contribution with the previous state.",
          "buck",{...pwm},"Reverse channel conduction",0.72),
        scope("Lengthen the diode interval",
          "Dead time is now 260 ns. Compare the width of the gate-off freewheel interval with the original 150 ns case. The inductor-current setting is unchanged, so the main difference is how long the diode conducts.",
          "buck",{...pwm,dead:260},"High-to-low dead time",0.559),
        scope("Inspect the falling drain voltage",
          "Change to the clamped-inductive turn-on. During the Miller interval ID is close to the load current, VDS falls, and the driver continues to supply gate charge. Compare VGS with VDS at the same cursor.",
          "inductive",{...pwm},"Miller plateau · drain falling",0.161)
      ]},
    {id:"inverter",title:"Charge a CMOS output",icon:"activity",
      summary:"Use rail ties, the common input, and a capacitive load to connect transistor motion to inverter output voltage.",
      steps:[
        station("Identify the pull-up path",
          "With IN at 0 V and VDD at 3.3 V, PMOS holds OUT high. Locate its n-well tie, then the grounded NMOS body tie. A settled load capacitor draws essentially zero DC current.",
          "cmos","structure","transfer",{...inverter}),
        station("Watch both devices conduct",
          "Pause 6 ns into a 12 ns rising input. IN is at mid-supply, both channels conduct, and the output still depends on its stored charge. Inspect the supply-current readout alongside the falling output.",
          "cmos","current","transient",{...inverter,time:6}),
        station("Increase output capacitance",
          "At the same instant and input voltage, the load is now 60 pF instead of 15 pF. Compare OUT. More charge must leave the larger capacitor for the same change in output voltage.",
          "cmos","carriers","transient",{...inverter,cap:60,time:6}),
        station("Charge the load through PMOS",
          "Reverse the input edge. The initially low output rises as the PMOS pull-up supplies charge. Follow holes from the VDD-side source toward the shared output contact.",
          "cmos","carriers","transient",{...inverter,direction:"fall",time:11})
      ]},
    {id:"bcd-trip",title:"Trip a protected BCD switch",icon:"chip",
      summary:"Trace a temperature signal from its bipolar sensor through CMOS logic to a lateral power transistor.",
      steps:[
        station("Find the enabled load path",
          "At 40 °C, the enabled low-side switch is below its 90 °C trip point. Identify the three device families. Load current enters the DMOS output and returns through its source.",
          "bcd","current","temperature",{...protectedSwitch}),
        station("Cross the sensor reference",
          "At 100 °C the biased bipolar sensor has a lower VBE than its value at 90 °C. Inspect the sensor and the model's trip threshold. This crossing changes the comparator output.",
          "bcd","structure","temperature",{...protectedSwitch,block:"sensor",temp:100}),
        station("Follow the driver decision",
          "Enable remains asserted while the thermal trip is active. Inspect the CMOS control block. Its output pulls the power gate down and removes gate overdrive.",
          "bcd","structure","temperature",{...protectedSwitch,block:"logic",temp:100}),
        station("Inspect the blocking LDMOS",
          "The external resistive load pulls OUT up toward the 12 V bus while load current falls to the off-state value. Inspect the lateral drift region supporting voltage at the disabled output stage.",
          "bcd","field","temperature",{...protectedSwitch,block:"output",temp:100})
      ]},
    {id:"ate",title:"Measure a MOSFET on ATE",icon:"sliders",
      summary:"Set the force conditions, read a specified extraction point, and connect each reported value to its physical origin.",
      steps:[
        measurement("Extract a specified threshold",
          "Sweep the gate at VDS = 100 mV. Read VGS at 0.25 mA, then raise the criterion to 1 mA and compare the crossing. Both measurements use the same transistor and body bias.",
          "threshold",{criterion:0.25,body:0,temp:25}),
        measurement("Sense the pulsed on-voltage",
          "Force 8 A with the gate at 8 V. Divide the end-of-pulse Kelvin voltage by the current. Lengthen the 100 µs pulse to see junction heating change the sensed resistance.",
          "ron",{gate:8,load:8,pulse:100,temp:25}),
        measurement("Integrate the gate current",
          "The fixture forces 2 mA into the gate and measures VGS against accumulated charge. Increase IG to 4 mA. The same charge is delivered in half the time in this quasi-static charge model.",
          "gatecharge",{gate:8,load:8,bus:24,gateCurrent:2,temp:25}),
        measurement("Separate the reverse-charge terms",
          "The low-side diode initially carries 8 A. After commutation, integrate the negative ISD area from the zero crossing through the tail. Compare stored-carrier charge with the output-capacitance contribution.",
          "recovery",{load:8,bus:24,slew:100,temp:25})
      ]}
  ];

  root.ProbeLessons=lessons;
  if(typeof module!=="undefined" && module.exports) module.exports=lessons;
})(typeof window!=="undefined"?window:globalThis);
