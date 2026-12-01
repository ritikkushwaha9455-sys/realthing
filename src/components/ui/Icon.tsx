interface IconProps {
  name: string;
  className?: string;
  filled?: boolean;
}

/** Material Symbols icon. Always decorative: give the surrounding control a label. */
export function Icon({ name, className = '', filled = false }: IconProps) {
  return (
    <span className={`material-symbols-outlined ${filled ? 'icon-filled' : ''} ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}
