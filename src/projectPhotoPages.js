// 보고서 별지의 순서를 한글·PDF·인쇄에서 통일한다. 세로 사진은 한 쪽을 온전히 쓴다.
export function photoPages(photos=[]) {
  const pages=[];
  const landscape=photo=>photo.width>=photo.height;
  for(let i=0;i<photos.length;) {
    const count=i+1<photos.length && landscape(photos[i]) && landscape(photos[i+1])?2:1;
    pages.push(photos.slice(i,i+count));
    i+=count;
  }
  return pages;
}
