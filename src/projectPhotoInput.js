import { MAX_PHOTO_BYTES, MAX_PHOTO_SIDE, normalizeProjectPhotos } from "./projectPhotos.js";

const originalLimit = 30 * 1024 * 1024;
const maxPixels = 64000000;
const jpegPrefix = "data:image/jpeg;base64,";

function supported(bytes) {
  const signature = (...start) => start.every((b,i)=>bytes[i]===b);
  return signature(255,216,255) ||
    signature(137,80,78,71,13,10,26,10) ||
    (signature(82,73,70,70) && [87,69,66,80].every((b,i)=>bytes[8+i]===b));
}

// 원본의 위치·기기 정보와 파일 이름은 보내지 않는다. 방향을 반영한 화소만 JPEG로 저장한다.
export async function preparePhoto(file) {
  if (file.size>originalLimit) throw new Error("원본 파일은 30MB 이하로 선택하세요.");
  if (!supported(new Uint8Array(await file.slice(0,12).arrayBuffer())))
    throw new Error("JPG, PNG, WebP 사진을 선택하세요.");

  const image=new Image();
  const url=URL.createObjectURL(file);
  const canvas=document.createElement("canvas");
  try {
    image.decoding="async";
    await new Promise((resolve,reject)=>{
      image.onload=resolve;
      image.onerror=()=>reject(new Error("파일을 읽지 못했습니다."));
      image.src=url;
    });
    const w=image.naturalWidth, h=image.naturalHeight;
    if (!w || !h || w*h>maxPixels) throw new Error("해상도를 낮춘 사진을 선택하세요.");
    const ctx=canvas.getContext("2d",{alpha:false});
    let scale=Math.min(1,MAX_PHOTO_SIDE/Math.max(w,h));
    for (let pass=0;pass<6;pass++,scale*=.78) {
      const width=canvas.width=Math.max(1,Math.round(w*scale));
      const height=canvas.height=Math.max(1,Math.round(h*scale));
      ctx.fillStyle="#fff";
      ctx.fillRect(0,0,width,height);
      ctx.imageSmoothingQuality="high";
      ctx.drawImage(image,0,0,width,height);
      for (const quality of [.86,.72,.6]) {
        const dataUrl=canvas.toDataURL("image/jpeg",quality);
        if (!dataUrl.startsWith(jpegPrefix)) break;
        // 서버에 저장하는 형식과 맞춰 다시 열어도 같은 파일은 한 번만 추가한다.
        if ((dataUrl.length-jpegPrefix.length)*.75<=MAX_PHOTO_BYTES)
          return normalizeProjectPhotos([{dataUrl,width,height,caption:""}])[0];
      }
    }
    throw new Error("사진 용량을 줄인 뒤 다시 추가하세요.");
  } finally {
    URL.revokeObjectURL(url);
    image.removeAttribute("src");
    canvas.width=canvas.height=0;
  }
}
