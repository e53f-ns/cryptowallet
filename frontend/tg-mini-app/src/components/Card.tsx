interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  small?: boolean;
}

export default function Card({ children, className = '', onClick, small }: CardProps) {
  return (
    <div
      className={`card ${small ? 'card-sm' : ''} ${className}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
    >
      {children}
    </div>
  );
}
