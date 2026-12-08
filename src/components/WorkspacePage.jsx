import WorkspaceNav from './WorkspaceNav';

export default function WorkspacePage({ children, className = '' }) {
  return <main className={`workspace-route ${className}`}><WorkspaceNav />{children}</main>;
}
