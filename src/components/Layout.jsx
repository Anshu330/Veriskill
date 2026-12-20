import React from 'react'
import { useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import Topbar from './Topbar'
import ToastContainer from './ToastContainer'

function getPageTheme(pathname, globalTheme) {
  const isLightMode = globalTheme === 'light'

  if (pathname === '/') return { className: 'theme-landing', isLight: isLightMode }
  if (pathname === '/auth') return { className: 'theme-auth', isLight: isLightMode }
  if (pathname === '/overview') return { className: 'theme-overview', isLight: isLightMode }
  if (pathname === '/assessments') return { className: 'theme-assessments', isLight: isLightMode }
  if (pathname === '/skill-intelligence') return { className: 'theme-intelligence', isLight: isLightMode }
  if (pathname === '/learning-roadmap') return { className: 'theme-roadmap', isLight: isLightMode }
  if (pathname === '/skill-passport' || pathname.startsWith('/verify')) {
    return { className: 'theme-passport', isLight: isLightMode }
  }
  if (pathname === '/explore-talent') return { className: 'theme-recruiter', isLight: isLightMode }
  if (pathname === '/settings') return { className: 'theme-settings', isLight: isLightMode }
  return { className: 'theme-overview', isLight: isLightMode }
}

export default function Layout({ children }) {
  const location = useLocation()
  const { state } = useApp()
  const { className, isLight } = getPageTheme(location.pathname, state.theme)

  return (
    <div className={`experience-shell ${className} ${isLight ? 'mode-light' : 'mode-dark'}`}>
      <Topbar isLight={isLight} />
      <main style={{ flex: 1 }}>
        <div key={location.pathname} className="page-transition">
          {children}
        </div>
      </main>
      <ToastContainer />
    </div>
  )
}
