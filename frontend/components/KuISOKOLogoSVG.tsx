

import React from 'react';

interface KuISOKOLogoSVGProps {
  className?: string;
}

// The official circular badge artwork (bag+checkmark icon, wordmark, and tagline all baked into
// one image) - replaced the old inline hand-drawn SVG. Every call site sizes this by height with
// an auto width (`h-X w-auto`), which works cleanly since the source art is a 1:1 square. The
// width/height attributes below (same value, since it's always 1:1) aren't the actual rendered
// size - they just give the browser the image's intrinsic aspect ratio before it loads, so it can
// reserve the right amount of space up front instead of shifting surrounding content once the
// image's real dimensions are known.
const KuISOKOLogoSVG: React.FC<KuISOKOLogoSVGProps> = ({ className }) => (
  <img src="/branding/logo.png?v=2" alt="KuIsoko" width={100} height={100} className={className} />
);

export default KuISOKOLogoSVG;
