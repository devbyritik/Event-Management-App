// Website version (phones use AuthLayout.jsx).
import AuthFrame from '../../web/AuthFrame';

export default function AuthLayout({ heading, subheading, children }) {
  return <AuthFrame heading={heading} sub={subheading}>{children}</AuthFrame>;
}
