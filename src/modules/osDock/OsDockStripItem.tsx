import React from 'react';
import { Activity, Folder, Sparkles, Terminal } from 'lucide-react';
import {
  isHorizontalDockZone,
  type OsDockIconId,
  type OsDockPanelRegistration,
  type OsDockZoneId,
} from './osDockTypes';

export interface OsDockStripItemProps {
  panel: OsDockPanelRegistration;
  zone: OsDockZoneId;
  isHovered: boolean;
  hintTitle: string;
  onExpand: () => void;
  onHoverChange: (hovered: boolean) => void;
}

function renderDockIconCapsule(iconId?: OsDockIconId, customIcon?: string) {
  if (customIcon) {
    return (
      <span
        data-mx-tint="grid-ghost"
        style={{ background: 'transparent', border: 'none', boxShadow: 'none' }}
        className="w-6 h-6 flex items-center justify-center text-base leading-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.55)] transition-transform duration-200 group-hover:scale-115"
      >
        {customIcon}
      </span>
    );
  }
  const cls =
    'w-4 h-4 text-[var(--lumina-accent)] drop-shadow-[0_0_8px_var(--lumina-accent)] transition-transform duration-200 group-hover:scale-115 shrink-0';
  let iconNode: React.ReactNode;
  switch (iconId) {
    case 'folder':
      iconNode = <Folder strokeWidth={2.75} className={cls} />;
      break;
    case 'monitor':
      iconNode = <Activity strokeWidth={2.75} className={cls} />;
      break;
    case 'sparkles':
      iconNode = <Sparkles strokeWidth={2.75} className={cls} />;
      break;
    case 'terminal':
    default:
      iconNode = <Terminal strokeWidth={2.75} className={cls} />;
      break;
  }
  return (
    <span
      data-mx-tint="grid-ghost"
      style={{ background: 'transparent', border: 'none', boxShadow: 'none' }}
      className="w-6 h-6 flex items-center justify-center transition-transform duration-200 group-hover:scale-115"
    >
      {iconNode}
    </span>
  );
}

export const OsDockStripItem: React.FC<OsDockStripItemProps> = ({
  panel,
  zone,
  isHovered,
  hintTitle,
  onExpand,
  onHoverChange,
}) => {
  const horizontal = isHorizontalDockZone(zone);
  const isTop = zone === 'center-top';
  const isRight = zone === 'center-right';

  if (horizontal) {
    return (
      <button
        type="button"
        onClick={onExpand}
        onMouseEnter={() => onHoverChange(true)}
        onMouseLeave={() => onHoverChange(false)}
        onFocus={() => onHoverChange(true)}
        onBlur={() => onHoverChange(false)}
        title={hintTitle}
        className={`group relative pointer-events-auto flex ${
          isTop ? 'flex-col-reverse pt-0 pb-1.5' : 'flex-col pt-1.5 pb-0'
        } items-center gap-1 cursor-pointer min-w-[96px] px-4 focus:outline-none`}
      >
        <div
          className={`mx-tooltip inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[10px] font-semibold transition-all duration-200 ${
            isHovered
              ? 'opacity-100 translate-y-0 scale-100'
              : `opacity-0 ${isTop ? '-translate-y-1' : 'translate-y-1'} scale-95 pointer-events-none`
          }`}
        >
          <span>{panel.title}</span>
          {panel.badge && (
            <span className="text-[var(--lumina-accent-text,var(--lumina-accent))] font-mono">
              {panel.badge}
            </span>
          )}
        </div>
        {renderDockIconCapsule(panel.iconId, panel.icon)}
        <span className="h-[6px] w-16 group-hover:w-20 rounded-full bg-[var(--lumina-accent)]/85 group-hover:bg-[var(--lumina-accent)] shadow-[0_0_14px_var(--lumina-accent)] transition-all duration-200" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onExpand}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onHoverChange(true)}
      onBlur={() => onHoverChange(false)}
      title={hintTitle}
      className={`group relative pointer-events-auto flex ${
        isRight ? 'flex-row-reverse pr-0 pl-1.5' : 'flex-row pl-0 pr-1.5'
      } items-center gap-1.5 cursor-pointer py-2 focus:outline-none`}
    >
      <span className="w-[6px] h-14 group-hover:h-20 rounded-full bg-[var(--lumina-accent)]/85 group-hover:bg-[var(--lumina-accent)] shadow-[0_0_14px_var(--lumina-accent)] transition-all duration-200 shrink-0" />
      {renderDockIconCapsule(panel.iconId, panel.icon)}
      <div
        className={`mx-tooltip inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap transition-all duration-200 ${
          isHovered
            ? 'opacity-100 translate-x-0 scale-100'
            : `opacity-0 ${isRight ? 'translate-x-1' : '-translate-x-1'} scale-95 pointer-events-none`
        }`}
      >
        <span>{panel.title}</span>
        {panel.badge && (
          <span className="text-[var(--lumina-accent-text,var(--lumina-accent))] font-mono">
            {panel.badge}
          </span>
        )}
      </div>
    </button>
  );
};