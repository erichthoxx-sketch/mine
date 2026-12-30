// В запечатанном эпизоде логотип в шапке содержит непрозрачную светлую подложку.
// Снимаем только ее у точно известного PNG; исходная геометрия и размеры не меняются.
const markHash = 'db6db83f46583c94e5fecc122548d889404d37021f89159c4e46fe9da3fce12b';
const matte = [246,246,244], ink = [20,21,23];
const range = matte.reduce((sum,c,i)=>sum+c-ink[i],0);

// Антиалиас исходного рисунка — смешение этих двух цветов. Восстанавливаем
// непрозрачность штриха, не превращая его сглаженные края в жесткую маску.
export function removeMarkMatte(rgba) {
  for(let i=0;i<rgba.length;i+=4) {
    const coverage = Math.max(0,Math.min(1,
      (matte[0]-rgba[i]+matte[1]-rgba[i+1]+matte[2]-rgba[i+2])/range));
    const alpha = Math.round(rgba[i+3]*coverage);
    rgba[i]=ink[0]; rgba[i+1]=ink[1]; rgba[i+2]=ink[2]; rgba[i+3]=alpha;
  }
  return rgba;
}

async function transparentMarkURI(uri) {
  const image = new Image();
  await new Promise((resolve,reject)=>{
    image.onload=resolve; image.onerror=reject; image.src=uri;
  });
  if(image.naturalWidth!==180 || image.naturalHeight!==180)return null;
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth; canvas.height=image.naturalHeight;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return null;
  ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  removeMarkMatte(pixels.data);
  ctx.putImageData(pixels,0,0);
  return canvas.toDataURL('image/png');
}

export async function transparentEpisodeMarkBlob(blob,convert=transparentMarkURI) {
  const html=await blob.text();
  const matches=[...html.matchAll(/"mark":"(data:image\/png;base64,[A-Za-z0-9+/=]+)"/g)];
  if(matches.length!==1 || !html.includes('ui.mark.src=embeddedArt.mark;'))return blob;
  const match=matches[0], uri=match[1];
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uri));
  if([...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')!==markHash)return blob;
  const transparent=await convert(uri);
  if(typeof transparent!=='string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(transparent))return blob;
  return new Blob([html.slice(0,match.index),'"mark":"'+transparent+'"',html.slice(match.index+match[0].length)],{type:blob.type});
}
