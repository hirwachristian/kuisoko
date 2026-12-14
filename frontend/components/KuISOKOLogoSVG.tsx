

import React from 'react';

interface KuISOKOLogoSVGProps {
  className?: string;
}

// The official circular badge artwork
const KuISOKOLogoSVG: React.FC<KuISOKOLogoSVGProps> = ({ className }) => (
  <img src="/branding/logo.png?v=2" alt="KuIsoko" width={100} height={100} className={className} />
);

export default KuISOKOLogoSVG;
