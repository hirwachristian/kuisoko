import React from 'react';
import ContactSection from '../components/ContactSection';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

const ContactUs: React.FC = () => {
  useDocumentMeta({
    title: 'Contact Us - KuISOKO',
    description: 'Get in touch with KuISOKO - reach out with questions, feedback, or support requests.',
  });

  return (
    <div className="pt-12 pb-24">
      <ContactSection />
    </div>
  );
};

export default ContactUs;
