import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Phone, Mail, Info } from 'lucide-react';

type ContactPageData = {
  why_we_built_en: string;
  why_we_built_ar: string;
  developer_about_en: string;
  developer_about_ar: string;
  developer_contact_phone: string | null;
  tab_label_en: string;
  tab_label_ar: string;
};

const ContactPage = () => {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<ContactPageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios
      .get<ContactPageData>('/api/contact-page')
      .then((res) => setData(res.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  const lang = i18n.language === 'ar' ? 'ar' : 'en';
  const whyWeBuilt = data ? (lang === 'ar' ? data.why_we_built_ar : data.why_we_built_en) : '';
  const developerAbout = data ? (lang === 'ar' ? data.developer_about_ar : data.developer_about_en) : '';
  const contactPhone = data?.developer_contact_phone ?? null;

  if (loading) {
    return (
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl mx-auto">
          <div className="brutal-card bg-brutal-cream">
            <p className="font-bold">{t('loading')}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <h1 className="text-2xl font-black uppercase tracking-tight border-b-2 border-brutal-black pb-3">
          {t('tab_contact')}
        </h1>

        <section className="brutal-card bg-brutal-cream">
          <h2 className="text-xl font-black uppercase tracking-tight flex items-center gap-2 mb-3">
            <Info size={24} /> {t('contact_why_we_built_heading')}
          </h2>
          <div className="prose prose-brutal max-w-none">
            {whyWeBuilt ? (
              <p className="whitespace-pre-wrap font-medium text-brutal-black/90">{whyWeBuilt}</p>
            ) : (
              <p className="text-brutal-black/60">{t('contact_no_content')}</p>
            )}
          </div>
        </section>

        <section className="brutal-card bg-brutal-cream">
          <h2 className="text-xl font-black uppercase tracking-tight flex items-center gap-2 mb-3">
            <Mail size={24} /> {t('contact_developer_heading')}
          </h2>
          <div className="prose prose-brutal max-w-none space-y-3">
            {developerAbout ? (
              <p className="whitespace-pre-wrap font-medium text-brutal-black/90">{developerAbout}</p>
            ) : (
              <p className="text-brutal-black/60">{t('contact_no_content')}</p>
            )}
            {contactPhone && (
              <p className="pt-2">
                <span className="font-bold block mb-1">{t('contact_developer_contact_label')}</span>
                <a
                  href={`tel:${contactPhone}`}
                  className="brutal-btn bg-brutal-blue inline-flex items-center gap-2"
                  aria-label={t('contact_developer_contact_label')}
                >
                  <Phone size={18} /> <span className="font-mono dir-ltr" dir="ltr">{contactPhone}</span>
                </a>
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default ContactPage;
