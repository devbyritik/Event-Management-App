import { formatDate } from '../constants/rewards';
import { canEditTemplate } from '../lib/certificateTemplates';
import { A, Btn, Chip, Empty, Grid, Loading, Page } from './kit';

export default function CertificateDesignsWeb({ user, allowed, items, loading, error }) {
  return (
    <Page title="Certificate designs" sub="Upload a certificate once, then reuse it for any event when you publish results." actions={allowed ? <Btn icon="upload" href="/certificateDesigner">New design</Btn> : null}>
      {!allowed ? <Empty icon="lock" title="Not available" text="Only Heads and Admins of an organisation can manage certificate designs." /> : loading ? <Loading /> : !items.length ? (
        <Empty icon="brush" title={error ? 'Could not load designs' : 'No certificate designs yet'} text={error ? 'Check your connection and reload the page.' : 'Upload your certificate as a PNG or JPG. The names, team, position and date are placed for you.'}><Btn icon="upload" href="/certificateDesigner">Upload a design</Btn></Empty>
      ) : (
        <Grid min={320}>
          {items.map((t) => (
            <A key={t.id} href={`/certificateDesigner?id=${t.id}`} className="w-evcard">
              <div style={{ aspectRatio: t.width && t.height ? `${t.width}/${t.height}` : '1.414', background: '#F3EFFC', maxHeight: 300, display: 'flex', justifyContent: 'center' }}>{t.thumb ? <img src={t.thumb} alt="" style={{ maxWidth: '100%', width: '100%', height: '100%', objectFit: 'contain' }} /> : null}</div>
              <div className="w-evbody"><h3>{t.name}</h3><div className="w-evfoot"><span>{[t.ownerName || 'Staff', t.updatedAt ? formatDate(t.updatedAt) : ''].filter(Boolean).join(', ')}</span>{canEditTemplate(user, t) ? null : <Chip tone="grey">Shared</Chip>}</div></div>
            </A>
          ))}
        </Grid>
      )}
    </Page>
  );
}
