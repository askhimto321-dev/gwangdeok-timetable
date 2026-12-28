import React from 'react';
import { BookOpen, Layers } from 'lucide-react';
import { SUPPORT_BAND_META, trackAccentKey } from './admissionMetrics.js';
import './naviBadges.css';

export function NaviTypeBadge({ kind }) {
  const key = trackAccentKey(kind);
  const Icon = key === 'academic' ? BookOpen : key === 'general' ? Layers : null;
  return <span className="nv-type-badge" data-nv-type={key}>
    {Icon && <Icon size={14} strokeWidth={2.2} aria-hidden="true"/>}{kind || '전형 확인'}
  </span>;
}

export function NaviBandBadge({ label, count }) {
  return <span className="nv-band-badge" data-nv-band={SUPPORT_BAND_META[label]?.key || 'none'}>
    {label || '판정 없음'}{count != null && <span className="nv-band-count">{count}</span>}
  </span>;
}
