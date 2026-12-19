// 브라우저와 서버가 같은 형식으로 활동 사진을 검사한다.
// 6장을 base64로 바꿔도 별도 사진 문서의 900 KiB 한도 안에 들어간다.
export const MAX_PHOTOS=6;
export const MAX_PHOTO_BYTES=100*1024;
export const MAX_PHOTO_SIDE=1600;
export const MAX_CAPTION_LENGTH=80;

const prefix="data:image/jpeg;base64,";
function check(ok,message="활동 사진을 확인할 수 없습니다. 파일을 다시 선택하세요.") {
  if (!ok) throw Object.assign(new Error(message),{projectError:true});
}

// 파일 이름이나 요청에 적힌 크기를 신뢰하지 않는다. 캔버스에서 만든 JPEG의
// 프레임과 스캔 경계를 확인하고, 위치·촬영 정보가 담길 수 있는 부가 영역은 버린다.
function jpeg(dataUrl,width,height) {
  check(typeof dataUrl==="string" && dataUrl.startsWith(prefix));
  const encoded=dataUrl.slice(prefix.length);
  check(encoded.length<=4*Math.ceil(MAX_PHOTO_BYTES/3));
  let bytes;
  try { bytes=atob(encoded); } catch { check(false); }
  check(bytes.length<=MAX_PHOTO_BYTES && btoa(bytes)===encoded);
  const byte=i=>bytes.charCodeAt(i);
  const word=i=>byte(i)*256+byte(i+1);
  check(word(0)===0xffd8);
  let i=2, start=0, result="", frame=false, scan=false, quant=false, huffman=false;
  while (i<bytes.length) {
    const marker=i;
    check(byte(i++)===0xff);
    while (byte(i)===0xff) i++;
    const type=byte(i++);
    if (type===0xd9) {
      check(scan && i===bytes.length);
      return prefix+btoa(result+bytes.slice(start));
    }
    const length=word(i), end=i+length;
    check(length>=2 && end<=bytes.length);
    if ((type>=0xe0 && type<=0xef) || type===0xfe) {
      if (!(type===0xe0 && length===16 && bytes.startsWith("JFIF\0",i+2))) {
        result+=bytes.slice(start,marker);
        start=end;
      }
    } else if (type===0xc0 || type===0xc1 || type===0xc2) {
      check(!frame && length===17 && byte(i+2)===8 && byte(i+7)===3);
      check(word(i+3)===height && word(i+5)===width);
      frame=true;
    } else if (type===0xdb) {
      check(length>=67);
      quant=true;
    } else if (type===0xc4) {
      check(length>=20);
      huffman=true;
    } else if (type===0xda) {
      const components=byte(i+2);
      check(frame && quant && huffman && components>=1 && components<=3 && length===6+2*components);
      i=end;
      while (i<bytes.length) {
        if (byte(i)!==0xff) { i++; continue; }
        const next=byte(i+1);
        if (next===0 || (next>=0xd0 && next<=0xd7)) i+=2;
        else break;
      }
      check(i>end);
      scan=true;
      continue;
    } else check(type===0xdd && length===4);
    i=end;
  }
  check(false);
}

export function normalizeProjectPhotos(photos) {
  check(Array.isArray(photos) && photos.length<=MAX_PHOTOS,"활동 사진은 최대 6장까지 등록할 수 있습니다.");
  return photos.map(photo=>{
    const {dataUrl,width,height,caption=""}=photo||{};
    check([width,height].every(n=>Number.isInteger(n) && n>0 && n<=MAX_PHOTO_SIDE));
    check(typeof caption==="string" && [...caption].length<=MAX_CAPTION_LENGTH &&
      !/[\u0000-\u001f\u007f\ud800-\udfff\ufffe\uffff]/u.test(caption),"사진 설명은 한 줄로 80자 이내로 작성하세요.");
    return {dataUrl:jpeg(dataUrl,width,height),width,height,caption:caption.normalize("NFC").trim()};
  });
}
