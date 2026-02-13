import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { User, Lock, MapPin, ArrowLeft } from 'lucide-react';

const ManagerLoginPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ username: '', password: '' });
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post('/api/manager/login', formData);
      navigate('/manager/dashboard');
    } catch (err) {
      setError('Invalid username or password');
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-brutal-cream">
      <div className="absolute top-4 left-4 flex items-center gap-4">
        <Link
          to="/"
          className="brutal-btn-icon flex items-center gap-2 text-brutal-black no-underline"
        >
          <ArrowLeft size={18} strokeWidth={2.5} />
          <span className="font-bold">Return to home</span>
        </Link>
      </div>

      <Link to="/" className="flex items-center gap-2 mb-8 no-underline text-brutal-black hover:opacity-90 transition-opacity">
        <div className="brutal-logo-icon">
          <MapPin size={28} strokeWidth={2.5} />
        </div>
        <span className="font-black text-2xl tracking-tight">{t('app_name')}</span>
      </Link>

      <div className="brutal-card w-full max-w-md bg-brutal-white">
        <h1 className="text-2xl font-black mb-8 text-center uppercase tracking-tight">{t('login')}</h1>
        
        {error && (
          <div className="bg-red-100 border-2 border-brutal-black p-3 mb-6 font-bold text-red-600 shadow-brutal-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block font-black mb-2 flex items-center gap-2">
              <User size={18} /> Username
            </label>
            <input
              type="text"
              required
              className="brutal-input w-full"
              value={formData.username}
              onChange={e => setFormData({...formData, username: e.target.value})}
            />
          </div>
          <div>
            <label className="block font-black mb-2 flex items-center gap-2">
              <Lock size={18} /> Password
            </label>
            <input
              type="password"
              required
              className="brutal-input w-full"
              value={formData.password}
              onChange={e => setFormData({...formData, password: e.target.value})}
            />
          </div>
          <button type="submit" className="w-full brutal-btn bg-brutal-blue text-xl py-4 mt-4">
            {t('login')}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ManagerLoginPage;
