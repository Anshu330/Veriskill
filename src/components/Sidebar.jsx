import React from 'react'
import {
  LayoutDashboard,
  ClipboardCheck,
  BarChart2,
  Map,
  Award,
  Users,
  Settings,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useApp } from '../context/AppContext'

export default function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const { t, state, round1Passed, verifiedDomains, qualificationLevel } = useApp()

  const studentNav = [
    { to: '/', label: t.nav.overview, icon: LayoutDashboard, end: true },
    {
      to: '/assessments',
      label: t.nav.assessments,
      icon: ClipboardCheck,
      dot: round1Passed ? (verifiedDomains.length > 0 ? 'green' : 'purple') : null,
    },
    { to: '/skill-intelligence', label: t.nav.intelligence, icon: BarChart2 },
    { to: '/learning-roadmap', label: t.nav.roadmap, icon: Map },
    {
      to: '/skill-passport',
      label: t.nav.passport,
      icon: Award,
      dot: verifiedDomains.length > 0 ? 'green' : round1Passed ? 'purple' : null,
    },
  ]

  const closeMobile = () => setMobileOpen(false)

  return (
    <>
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'mobile-open' : ''}`}
        onClick={closeMobile}
      />
      <aside className={`sidebar no-print ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <NavLink to="/" className="brand" onClick={closeMobile}>
            <div className="brand-mark">
              <ShieldCheck size={18} />
            </div>
            {!collapsed && (
              <div className="brand-text">
                <span className="brand-name">{t.brandName}</span>
                <span className="brand-sub">{t.brandTag}</span>
              </div>
            )}
          </NavLink>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {studentNav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={closeMobile}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={18} className="nav-icon" />
                {!collapsed && <span>{item.label}</span>}
                {!collapsed && item.dot && (
                  <span className={`nav-dot ${item.dot === 'purple' ? 'purple' : ''}`} />
                )}
              </NavLink>
            )
          })}

          <div className="nav-divider" />

          <NavLink
            to="/explore-talent"
            onClick={closeMobile}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            title={collapsed ? t.nav.talent : undefined}
          >
            <Users size={18} className="nav-icon" />
            {!collapsed && <span>{t.nav.talent}</span>}
          </NavLink>

          <NavLink
            to="/settings"
            onClick={closeMobile}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            title={collapsed ? t.nav.settings : undefined}
          >
            <Settings size={18} className="nav-icon" />
            {!collapsed && <span>{t.nav.settings}</span>}
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <NavLink to="/settings" className="sidebar-profile" onClick={closeMobile}>
            <div className="avatar">{state.profile.initials}</div>
            {!collapsed && (
              <div className="sidebar-profile-meta">
                <span className="sidebar-profile-name">{state.profile.name}</span>
                <span className="sidebar-profile-level">{qualificationLevel}</span>
              </div>
            )}
          </NavLink>
        </div>
      </aside>
    </>
  )
}
