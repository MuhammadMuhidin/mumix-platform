import CopyrightYear from './copyright-year-view.jsx';
import { copyrightYear } from './copyright-year.mjs';
import { ecosystem, footerIcons } from './ecosystem-footer-data.mjs';

/** @param {{name: keyof typeof footerIcons}} props */
function FooterIcon({ name }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={footerIcons[name]}/></svg>;
}

export default function EcosystemFooter() {
  return <footer className="mumix-ecosystem-footer">
    <div className="mumix-footer-main">
      <div className="mumix-footer-identity">
        <strong className="mumix-footer-brand">{ecosystem.brand}</strong>
        <p>{ecosystem.tagline}</p>
      </div>
      <div className="mumix-footer-contacts">
        <span className="mumix-footer-location"><FooterIcon name="location"/><span>{ecosystem.location}</span></span>
        <a href={ecosystem.whatsappHref} target="_blank" rel="noopener noreferrer"><FooterIcon name="whatsapp"/><span>WhatsApp</span></a>
        <a href={ecosystem.emailHref}><FooterIcon name="email"/><span>Email</span></a>
      </div>
    </div>
    <p className="mumix-footer-copyright"><a href={ecosystem.home}><span>© {ecosystem.since}–<CopyrightYear initialYear={copyrightYear()}/> {ecosystem.brand}</span></a></p>
  </footer>;
}
