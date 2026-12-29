// Website version of the login / sign-up frame (phones use LoginLayout.jsx).
import AuthFrame from '../../web/AuthFrame';

export const LoginTheme = {
  canvas: '#FBF3F8',
  ink: '#1F1A3D',
  inkMuted: '#5B5675',
  violet: '#4F46E5',
  button: ['#4F46E5', '#4F46E5'],
};

export default function LoginLayout({ heading, compact, footer, children }) {
  return (
    <AuthFrame heading={heading} footer={footer} sub={compact ? 'It takes about a minute.' : 'Use your email or your Institute ID.'}>
      {children}
    </AuthFrame>
  );
}
