import PortalShell from '@/components/PortalShell';

export default function Layout({ children }) {
  return <PortalShell role="coordinator">{children}</PortalShell>;
}
