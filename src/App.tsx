import { Route, Routes } from 'react-router-dom';
import { publicFeatures } from './data/publicFeatures';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { SelectorPage } from './pages/SelectorPage';
import { AboutPage } from './pages/AboutPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';
import { DisclaimerPage } from './pages/DisclaimerPage';
import { CheckGamePage } from './pages/CheckGamePage';
import { NumberTrainerPage } from './pages/NumberTrainerPage';
import { SalaryCalculatorPage } from './pages/SalaryCalculatorPage';
import { CalendarPage } from './pages/CalendarPage';
import { MapPage } from './pages/MapPage';
import { CertificatePage } from './pages/CertificatePage';
import { VenuePage } from './pages/VenuePage';
import { ExperiencePage } from './pages/ExperiencePage';
import { ExperiencePostPage } from './pages/ExperiencePostPage';
import { ResourceGuidePage } from './pages/ResourceGuidePage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<LandingPage />} />
        <Route path="selector" element={<SelectorPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="disclaimer" element={<DisclaimerPage />} />
        {publicFeatures.games && <Route path="check-game" element={<CheckGamePage />} />}
        {publicFeatures.games && <Route path="number-trainer" element={<NumberTrainerPage />} />}
        {publicFeatures.salary && <Route path="salary" element={<SalaryCalculatorPage />} />}
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="scores-map" element={<MapPage />} />
        <Route path="certificates" element={<CertificatePage />} />
        <Route path="venues" element={<VenuePage />} />
        {publicFeatures.experience && <Route path="experience" element={<ExperiencePage />} />}
        {publicFeatures.experience && <Route path="experience/:id" element={<ExperiencePostPage />} />}
        <Route path="methodology" element={<ResourceGuidePage guidePath="/methodology" />} />
        <Route path="*" element={<LandingPage />} />
      </Route>
    </Routes>
  );
}
