interface BrandWordmarkProps {
  as?: 'span' | 'h1';
  className?: string;
}

export function BrandWordmark({ as: Tag = 'span', className = '' }: BrandWordmarkProps) {
  return (
    <Tag className={`brand-wordmark${className ? ` ${className}` : ''}`}>
      <span className="brand-wordmark-primary"><span className="nav-decorative-letter">M</span>an<span className="nav-decorative-letter">a</span></span>
      <span className="brand-wordmark-secondary"> Market</span>
    </Tag>
  );
}
