// 학교 홈은 첫 사진만 접속 시각에 맞추고, 이후에는 사용자가 고른 장면을 유지할 수 있다.
export const campusScenes = [
  { src: "/images/kd-dec-grass.webp", label: "아침 이슬 맺힌 운동장", position: "69% 53%" },
  { src: "/images/kd-dec-roof.webp", label: "구름이 걸린 학교 옥상", position: "67% 42%" },
  { src: "/images/kd-dec-walk.webp", label: "노을 진 하굣길", position: "52% 57%" },
  { src: "/images/kd-dec-night.webp", label: "어스름에 불이 켜진 교실", position: "73% 87%" },
];

export function firstCampusScene(hour) {
  if (hour < 5 || hour >= 19) return 3;
  if (hour >= 16) return 2;
  if (hour >= 11) return 1;
  return 0;
}

export function nextCampusScene(index, direction, failed) {
  const size = campusScenes.length;
  for (let step = 1; step <= size; step++) {
    const candidate = (index + step * direction + size) % size;
    if (!failed.includes(candidate)) return candidate;
  }
  return index;
}
