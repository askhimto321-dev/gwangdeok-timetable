import test from "node:test";
import assert from "node:assert/strict";
import { hwpPicture } from "../src/hwpPicture.js";

test("HWP 그림 레코드가 사진 설명과 BinData 참조, 세로형·가로형 원본 비율을 유지한다",()=>{
  for(const [width,height,index] of [[12500,7500,1],[4901,8101,6]]){
    const caption="활동 사진 "+index+" 📷";
    const id=0x70001200+index;
    const records=hwpPicture({id,width,height,index,caption});
    assert.deepEqual(records.map(r=>[r.tag,r.level,r.data.length]),
      [[71,0,48+2*caption.length],[76,1,196],[85,2,91]]);
    const [header,shape,pic]=records.map(r=>Buffer.from(r.data));
    assert.equal(header.toString("ascii",0,4)," osg");
    assert.equal(header.readUInt32LE(4)&1,1);
    assert.equal(header.readUInt32LE(36),id);
    assert.equal(header.toString("utf16le",46,46+2*header.readUInt16LE(44)),caption);
    assert.equal(shape.toString("ascii",0,8),"cip$cip$");
    for(const [record,offset] of [[header,16],[shape,20],[shape,28],[pic,28],[pic,52],[pic,82]]){
      assert.equal(record.readUInt32LE(offset),width);
      assert.equal(record.readUInt32LE(offset+4),height);
    }
    for(const offset of [52,100,148]){
      assert.deepEqual(Array.from({length:6},(_,i)=>shape.readDoubleLE(offset+8*i)),[1,0,0,0,1,0]);
    }
    assert.equal(pic.readUInt16LE(71),index);
    assert.notEqual(pic.readUInt32LE(74),id);
  }
});
