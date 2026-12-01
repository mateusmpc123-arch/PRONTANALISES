import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { SiteProvider } from './context/SiteContext';
import { AuthProvider } from './context/AuthContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { ExamsPage } from './pages/ExamsPage';
import { ExamDetailPage } from './pages/ExamDetailPage';
import { ConsultationsPage } from './pages/ConsultationsPage';
import { DoctorsPage } from './pages/DoctorsPage';
import { InsurancePage } from './pages/InsurancePage';
import { BlogPage } from './pages/BlogPage';
import { BlogPostPage } from './pages/BlogPostPage';
import { BookingPage } from './pages/BookingPage';
import { ResultsPage } from './pages/ResultsPage';
import { ContactPage } from './pages/ContactPage';
import { CookiePolicyPage, LgpdPage, PrivacyPolicyPage, TermsOfUsePage } from './pages/LegalPages';
import { PatientPortalPage } from './pages/PatientPortalPage';
import { AdminPage } from './pages/AdminPage';
import { InstallPage } from './pages/InstallPage';
import { NotFoundPage } from './pages/NotFoundPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <SiteProvider>
        <AuthProvider>
          <ScrollToTop />
          <Layout>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/sobre-nos" element={<AboutPage />} />
              <Route path="/exames-laboratoriais" element={<ExamsPage />} />
              <Route path="/exames-laboratoriais/:slug" element={<ExamDetailPage />} />
              <Route path="/consultas-medicas" element={<ConsultationsPage />} />
              <Route path="/corpo-clinico" element={<DoctorsPage />} />
              <Route path="/convenios" element={<InsurancePage />} />
              <Route path="/blog" element={<BlogPage />} />
              <Route path="/blog/:slug" element={<BlogPostPage />} />
              <Route path="/agendar" element={<BookingPage />} />
              <Route path="/resultados-de-exames" element={<ResultsPage />} />
              <Route path="/contato" element={<ContactPage />} />
              <Route path="/privacidade" element={<PrivacyPolicyPage />} />
              <Route path="/cookies" element={<CookiePolicyPage />} />
              <Route path="/termos-de-uso" element={<TermsOfUsePage />} />
              <Route path="/lgpd" element={<LgpdPage />} />
              <Route path="/portal-do-paciente" element={<PatientPortalPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/install" element={<InstallPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Layout>
        </AuthProvider>
      </SiteProvider>
    </BrowserRouter>
  );
}
