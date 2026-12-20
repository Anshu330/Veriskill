import React from 'react'
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import Layout from './components/Layout'
import Landing from './pages/Landing'
import Auth from './pages/Auth'
import Overview from './pages/Overview'
import Assessments from './pages/Assessments'
import SkillIntelligence from './pages/SkillIntelligence'
import LearningRoadmap from './pages/LearningRoadmap'
import SkillPassport from './pages/SkillPassport'
import ExploreTalent from './pages/ExploreTalent'
import ProfileSettings from './pages/ProfileSettings'
import './App.css'

function RequireRole({ allowedRoles, children }) {
  const { authUser } = useApp()
  const location = useLocation()

  if (!authUser) {
    const next = encodeURIComponent(location.pathname)
    return <Navigate to={`/auth?next=${next}`} replace />
  }

  if (allowedRoles && !allowedRoles.includes(authUser.role)) {
    const fallback = authUser.role === 'recruiter' ? '/explore-talent' : '/overview'
    return <Navigate to={fallback} replace />
  }

  return children
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/auth" element={<Auth />} />
            <Route
              path="/overview"
              element={
                <RequireRole allowedRoles={['student']}>
                  <Overview />
                </RequireRole>
              }
            />
            <Route
              path="/assessments"
              element={
                <RequireRole allowedRoles={['student']}>
                  <Assessments />
                </RequireRole>
              }
            />
            <Route
              path="/skill-intelligence"
              element={
                <RequireRole allowedRoles={['student']}>
                  <SkillIntelligence />
                </RequireRole>
              }
            />
            <Route
              path="/learning-roadmap"
              element={
                <RequireRole allowedRoles={['student']}>
                  <LearningRoadmap />
                </RequireRole>
              }
            />
            <Route
              path="/skill-passport"
              element={
                <RequireRole allowedRoles={['student']}>
                  <SkillPassport />
                </RequireRole>
              }
            />
            <Route
              path="/explore-talent"
              element={
                <RequireRole allowedRoles={['recruiter']}>
                  <ExploreTalent />
                </RequireRole>
              }
            />
            <Route
              path="/settings"
              element={
                <RequireRole allowedRoles={['student', 'recruiter']}>
                  <ProfileSettings />
                </RequireRole>
              }
            />
            <Route path="/verify/:ref" element={<SkillPassport />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </AppProvider>
  )
}
