import React from 'react';
import AboutSection from '../components/AboutSection';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

const AboutUs: React.FC = () => {
  useDocumentMeta({
    title: 'About Us - KuISOKO',
    description: 'Learn about KuISOKO - your marketplace, your way. Our mission is to make quality products accessible to everyone across Rwanda.',
  });

  return (
    <div className="pt-12 pb-24">
      <AboutSection />
    </div>
  );
};

export default AboutUs;
