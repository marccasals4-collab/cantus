export type WindowBox={x:number;y:number;w:number;h:number}
export const whole:WindowBox={x:0,y:0,w:1,h:1}
// Crop only near-white borders. Keep at least 76% of each dimension,
// plus breathing room beyond the outermost ink (including a page number).
export function bounds(data:Uint8ClampedArray,w:number,h:number):WindowBox{
  let l=w,r=-1,t=h,b=-1
  for(let y=0;y<h;y++)for(let x=0,i=y*w*4;x<w;x++,i+=4) {
    if(data[i+3]<25 || Math.min(data[i],data[i+1],data[i+2])>=248)continue
    if(x<l)l=x
    if(x>r)r=x
    if(y<t)t=y
    if(y>b)b=y
  }
  if(r<l || b<t)return whole
  const pad=Math.ceil(Math.min(w,h)*.014)+2
  const margin=(n:number,s:number)=>Math.max(0,Math.min(.12,(n-pad)/s))
  const x=margin(l,w),y=margin(t,h)
  return {x,y,w:1-x-margin(w-1-r,w),h:1-y-margin(h-1-b,h)}
}
export function margins(canvas:HTMLCanvasElement):WindowBox{
  try {
    const reduced=document.createElement('canvas')
    const k=Math.min(1,800/Math.max(canvas.width,canvas.height))
    const w=reduced.width=Math.ceil(canvas.width*k),h=reduced.height=Math.ceil(canvas.height*k)
    const ctx=reduced.getContext('2d',{willReadFrequently:true})!
    ctx.drawImage(canvas,0,0,w,h)
    return bounds(ctx.getImageData(0,0,w,h).data,w,h)
  } catch{return whole}
}
