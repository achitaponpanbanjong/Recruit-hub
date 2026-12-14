import { Link, useNavigate } from 'react-router-dom';
const VIDEO_URL = '/videos/santa.mp4';
export default function Landing() {
  const navigate = useNavigate();
  return <main className="page" id="top">
    <video className="video-bg" autoPlay loop muted playsInline preload="auto" aria-hidden="true"><source src={VIDEO_URL} type="video/mp4" /></video>
    <header className="nav">
      <button className="brand brand-button" onClick={() => navigate('/')}><img className="brand-logo" src="/bjc-bigc-logo.png" alt="BJC / Big C" /><span>RecruitHUB</span></button>
      <nav className="links" aria-label="Main navigation">
        <Link className="nav-link" to="/dashboard">Dashboard</Link><Link className="nav-link" to="/candidates">Candidates</Link><Link className="nav-link" to="/positions">Positions</Link><Link className="nav-link" to="/reports">Reports</Link><Link className="nav-link" to="/about">About</Link>
      </nav>
      <button className="support liquid-glass" onClick={() => navigate('/help')}>Help &amp; Support <span>↗</span></button>
    </header>
    <section className="hero" aria-labelledby="hero-title"><div className="hero-inner"><div className="hero-eyebrow animate-fade-rise"></div><h1 id="hero-title" className="animate-fade-rise">Talent That <em>Delivers.</em></h1><p className="subcopy animate-fade-rise-delay">Behind every data point is a person. Behind every hire is a future.<br />RecruitHUB connects recruiters, hiring teams, and talent — from sourcing to hire.</p><button className="hero-cta liquid-glass animate-fade-rise-delay-2" onClick={() => navigate('/login')}>Login <span>↗</span></button></div></section>
  </main>;
}
