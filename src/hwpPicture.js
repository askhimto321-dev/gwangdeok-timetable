// 한글 5.1.1.0 개체 공통 속성, 개체 요소, 그림 개체(표 69, 83~85, 107~108).
// 글자처럼 취급하는 그림 하나. 문단과 BinData 스트림은 문서 작성기가 만든다.
export function hwpPicture({id,width,height,index,caption=""}) {
  width=Math.round(width);
  height=Math.round(height);
  if(![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=0x7fffffff) ||
      !Number.isInteger(index)||index<1||index>0xffff ||
      !Number.isInteger(id)||id<0||id>0xffffffff ||
      typeof caption!=="string"||caption.length>0xffff) {
    throw new Error("한글 문서에 넣을 활동 사진의 크기와 설명을 확인하세요.");
  }
  const records=[];
  function record(tag,level,size) {
    const data=new Uint8Array(size);
    records.push({tag,level,data});
    return new DataView(data.buffer);
  }
  // 글자처럼 배치하고 폭과 높이를 절대값으로 고정한다. 설명은 UTF-16 단위.
  const control=record(71,0,48+2*caption.length);
  control.setUint32(0,0x67736f20,true); // 'gso '
  control.setUint32(4,0x042a6311,true);
  control.setUint32(16,width,true);
  control.setUint32(20,height,true);
  control.setUint32(24,index,true);
  control.setUint32(36,id,true);
  control.setUint16(44,caption.length,true);
  for(let i=0;i<caption.length;i++)control.setUint16(46+i*2,caption.charCodeAt(i),true);

  // 최상위 그림은 종류를 두 번 기록한다. 처음부터 셀에 맞춘 크기로
  // 삽입하므로 평행 이동, 확대/축소, 회전은 모두 단위 행렬이다.
  const shape=record(76,1,196);
  for(const offset of [0,4])shape.setUint32(offset,0x24706963,true); // '$pic'
  shape.setUint16(18,1,true);
  for(const offset of [20,28]){
    shape.setUint32(offset,width,true);
    shape.setUint32(offset+4,height,true);
  }
  shape.setUint32(36,0x24080000,true);
  shape.setInt32(42,Math.floor(width/2),true);
  shape.setInt32(46,Math.floor(height/2),true);
  shape.setUint16(50,1,true);
  for(const offset of [52,100,148]){
    shape.setFloat64(offset,1,true);
    shape.setFloat64(offset+32,1,true);
  }

  // 네 꼭짓점(x,y), 자르기 영역, 그림 효과 뒤의 크기까지 같은 좌표계를 쓴다.
  // 테두리, 여백, 밝기·대비·효과는 모두 0으로 둔다.
  const picture=record(85,2,91);
  [0,0,width,0,width,height,0,height,0,0,width,height]
    .forEach((n,i)=>picture.setInt32(12+4*i,n,true));
  picture.setUint16(71,index,true);
  picture.setUint32(74,id^0x40000000,true);
  picture.setUint32(82,width,true);
  picture.setUint32(86,height,true);
  return records;
}
