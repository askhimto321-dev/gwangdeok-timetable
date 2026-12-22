import React,{useEffect,useId,useRef,useState} from "react";
import { ArrowDown, ArrowUp, Camera, ChevronLeft, ChevronRight, Expand, ImagePlus, Trash2, Undo2, X } from "lucide-react";
import { MAX_CAPTION_LENGTH, MAX_PHOTOS } from "./projectPhotos.js";
import { photoPages } from "./projectPhotoPages.js";
import { preparePhoto } from "./projectPhotoInput.js";
import "./projectPhotoEditor.css";

function IconButton({label,icon:Icon,...props}) {
  return <button type="button" data-kdn-bare className="vp-btn vph-icon" title={label} aria-label={label} {...props}>
    <Icon size={17} aria-hidden="true"/>
  </button>;
}

function Preview({photos,index,select}) {
  const modal=useRef(null);
  const photo=photos[index];
  const last=photos.length-1;
  useEffect(()=>{modal.current.showModal();},[]);
  return <dialog ref={modal} className="vph-preview" aria-label="활동 사진 크게 보기"
    onClose={()=>select(null)} onClick={e=>{if (e.target===e.currentTarget) e.currentTarget.close();}}
    onKeyDown={e=>{
      if (e.key==="ArrowLeft" && index>0) select(index-1);
      if (e.key==="ArrowRight" && index<last) select(index+1);
    }}>
    <div>
      <div className="vph-line">
        <strong aria-live="polite">활동 사진　{index+1} / {photos.length}</strong>
        {last>0 && <>
          <IconButton label="이전 사진" icon={ChevronLeft} disabled={!index} onClick={()=>select(index-1)}/>
          <IconButton label="다음 사진" icon={ChevronRight} disabled={index===last} onClick={()=>select(index+1)}/>
        </>}
        <IconButton label="사진 닫기" icon={X} onClick={()=>modal.current.close()}/>
      </div>
      <img src={photo.dataUrl} alt={photo.caption || "활동 사진 "+(index+1)}/>
      {photo.caption && <p>{photo.caption}</p>}
    </div>
  </dialog>;
}

export default function ProjectPhotoEditor({photos=[],onChange,readOnly,onBusy,service=false}) {
  const input=useRef(null), pending=useRef(null);
  const title=useId();
  const [progress,setProgress]=useState("");
  const [message,setMessage]=useState("");
  const [removed,setRemoved]=useState(null);
  const [dragging,setDragging]=useState(false);
  const [preview,setPreview]=useState(null);
  useEffect(()=>()=>{pending.current?.onBusy?.(false);pending.current=null;},[]);
  if (readOnly && !photos.length) return null;
  const full=photos.length>=MAX_PHOTOS;
  const busy=!!progress;
  const pageCount=service ? 0 : photoPages(photos).length;
  async function add(files) {
    if (pending.current || readOnly || !files.length) return;
    if (files.length>MAX_PHOTOS-photos.length) {
      setMessage(full?"사진은 최대 "+MAX_PHOTOS+"장입니다.":"사진을 "+(MAX_PHOTOS-photos.length)+"장까지 더 선택할 수 있습니다.");
      return;
    }
    const token={onBusy};
    pending.current=token;
    setMessage("");
    onBusy?.(true);
    const next=[...photos], errors=[];
    try {
      // 한 번에 한 장만 디코딩한다. 다른 보고서를 연 경우 이전 작업은 반영하지 않는다.
      for (const [i,file] of files.entries()) {
        if (pending.current!==token) return;
        setProgress("변환 중 "+(i+1)+"/"+files.length);
        try {
          const photo=await preparePhoto(file);
          if (next.some(item=>item.dataUrl===photo.dataUrl))
            errors.push((i+1)+"번째 사진은 이미 추가했습니다.");
          else next.push(photo);
        } catch (e) {
          errors.push((i+1)+"번째 · "+(e?.constructor===Error ? e.message : "파일을 읽지 못했습니다."));
        }
      }
      if (pending.current!==token) return;
      if (next.length>photos.length) {
        onChange(next);
        setRemoved(null);
      }
      setMessage(errors.join(" "));
    } finally {
      if (pending.current===token) {
        pending.current=null;
        setProgress("");
        onBusy?.(false);
      }
    }
  }
  function move(index,by) {
    const next=[...photos];
    next.splice(index+by,0,...next.splice(index,1));
    onChange(next);
  }
  function remove(index) {
    setMessage("");
    setRemoved({index,photo:photos[index]});
    onChange(photos.filter((_,i)=>i!==index));
  }
  function restore() {
    const next=[...photos];
    next.splice(removed.index,0,removed.photo);
    setRemoved(null);
    setMessage("");
    onChange(next);
  }
  return <section className="vph" aria-labelledby={title} data-drag={dragging}
    onDragOver={e=>{
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      if (!readOnly && !busy) setDragging(true);
    }}
    onDragLeave={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);}}
    onDrop={e=>{e.preventDefault();setDragging(false);if (!e.currentTarget.closest("fieldset:disabled")) add(Array.from(e.dataTransfer.files));}}>
    <div className="vph-line">
      <h3 id={title}><Camera size={18} aria-hidden="true"/>활동 사진 <span>{readOnly?photos.length:photos.length+" / "+MAX_PHOTOS}장</span></h3>
      {pageCount>0 && <span className="vph-pages" aria-live="polite">출력 별지 {pageCount}쪽</span>}
      {service && !readOnly && <span className="vph-caption-hint">{photos.length ?
        "사진마다 활동 내용이 드러나도록 설명을 적어 주세요." : "사진을 여기에 끌어 놓거나 파일을 선택하세요."}</span>}
      {!readOnly && <>
        <input ref={input} type="file" hidden multiple accept="image/jpeg,image/png,image/webp"
          aria-label="활동 사진 파일" disabled={full || busy}
          onChange={e=>{const files=Array.from(e.target.files);e.target.value="";add(files);}}/>
        {!full && !busy && <span className="vph-formats">{dragging?"여기에 놓으세요":photos.length?"":"JPG · PNG · WebP"}</span>}
        <button type="button" data-kdn-bare className="vp-btn vph-add" disabled={busy || full}
          onClick={()=>input.current.click()} title="사진을 선택하거나 여기에 끌어 놓으세요">
          <ImagePlus size={17} aria-hidden="true"/>{progress || "사진 추가"}
        </button>
      </>}
    </div>
    {message && <p role="alert" className="vp-warn">{message}</p>}
    {!readOnly && removed && <div className="vph-removed" role="status">
      사진 {removed.index+1} 삭제됨
      <button type="button" data-kdn-bare className="vp-btn small plain" disabled={busy} onClick={restore}>
        <Undo2 size={15} aria-hidden="true"/>되돌리기
      </button>
    </div>}
    {!!photos.length && <ol data-count={photos.length} aria-label="보고서 사진 순서">
      {photos.map((photo,i)=>{
        const label="사진 "+(i+1);
        return <li key={i}>
          <button type="button" data-kdn-bare className="vph-thumb" onClick={()=>setPreview(i)}
            aria-label={label+" 크게 보기"} title="크게 보기">
            <img src={photo.dataUrl} alt={photo.caption || label}/>
            <Expand size={20} aria-hidden="true"/>
          </button>
          <strong>{label}{service && " 설명"}</strong>
          {readOnly ? <p>{photo.caption}</p> :
            <textarea rows={1} aria-label={label+" 설명"} placeholder={service ? "사진 내용 설명" : "사진 설명 (선택)"}
              disabled={busy} maxLength={MAX_CAPTION_LENGTH} value={photo.caption}
              onChange={e=>{
                const caption=e.target.value.replace(/[\u0000-\u001f\u007f\ud800-\udfff\ufffe\uffff]+/gu," ");
                onChange(photos.map((item,j)=>j===i?{...item,caption}:item));
              }}/>}
          {!readOnly && <div className="vph-actions">
            {photos.length>1 && <>
              <IconButton label={label+" 이전으로"} icon={ArrowUp} disabled={busy || !i} onClick={()=>move(i,-1)}/>
              <IconButton label={label+" 다음으로"} icon={ArrowDown} disabled={busy || i===photos.length-1} onClick={()=>move(i,1)}/>
            </>}
            <IconButton label={label+" 삭제"} icon={Trash2} disabled={busy} onClick={()=>remove(i)} data-remove/>
          </div>}
        </li>;
      })}
    </ol>}
    {photos[preview] && <Preview photos={photos} index={preview} select={setPreview}/>}
  </section>;
}
