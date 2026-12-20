import React from 'react'
import {
  Globe,
  BrainCircuit,
  BarChart3,
  Server,
  ShieldCheck,
  Cloud,
  Smartphone,
  Code2,
} from 'lucide-react'

const ICON_MAP = {
  Globe,
  BrainCircuit,
  BarChart3,
  Server,
  ShieldCheck,
  Cloud,
  Smartphone,
}

export default function DomainIcon({ name, size = 18, color }) {
  const Icon = ICON_MAP[name] || Code2
  return <Icon size={size} style={color ? { color } : undefined} />
}
