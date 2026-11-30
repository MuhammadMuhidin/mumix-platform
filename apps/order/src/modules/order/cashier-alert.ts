// Reconstructed from the selected C Cashier Alert preview: five strong pulses
// at 1120/1520 Hz, with odd harmonics and short click-free envelopes.
export const ALERT_SECONDS=1.455;
export const ALERT_RATE=44100;
export const ALERT_PULSES=[
 {start:0,duration:.18,hz:1120},
 {start:.255,duration:.18,hz:1120},
 {start:.51,duration:.23,hz:1520},
 {start:.9,duration:.18,hz:1120},
 {start:1.155,duration:.27,hz:1520},
] as const;

export function cashierAlertSamples(){
 const samples=new Float32Array(Math.round(ALERT_SECONDS*ALERT_RATE));
 for(const pulse of ALERT_PULSES){
  const start=Math.round(pulse.start*ALERT_RATE),count=Math.round(pulse.duration*ALERT_RATE);
  for(let i=0;i<count&&start+i<samples.length;i++){
   const t=i/ALERT_RATE,phase=2*Math.PI*pulse.hz*t;
   const envelope=Math.max(0,Math.min(1,t/.008,(pulse.duration-t)/.025));
   samples[start+i]=Math.max(-.78,Math.min(.78,.91277*envelope*(Math.sin(phase)+.28*Math.sin(3*phase)+.12*Math.sin(5*phase))));
  }
 }
 return samples;
}
