// 개인 사진 대신 가로·세로 각 1~8픽셀의 회색 JPEG 한 블록을 만든다.
export function photo(width=8,height=6,caption="") {
  if(![width,height].every(n=>Number.isInteger(n) && n>=1 && n<=8)) throw new RangeError();
  const huffman=[1,...Array(15).fill(0),0];
  const jpeg=Buffer.from([
    255,216,
    255,219,0,67,0,...Array(64).fill(1),
    255,192,0,17,8,0,height,0,width,3,1,17,0,2,17,0,3,17,0,
    255,196,0,38,0,...huffman,16,...huffman,
    255,218,0,12,3,1,0,2,0,3,0,0,63,0,3,
    255,217,
  ]);
  return {dataUrl:"data:image/jpeg;base64,"+jpeg.toString("base64"),width,height,caption};
}
