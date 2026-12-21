import { useEffect, useState } from 'react';
import { getBusinessProfile } from '../../services/universalBusiness';
import { resolveBusinessTemplate } from '../../types/businessTemplates';
import type { BusinessProfile } from '../../types/universalBusiness';

export function BusinessTemplateStatusCard({ tenantId }: { tenantId?: string }) {
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!tenantId) { setProfile(null); return () => { active = false; }; }
    setLoading(true);
    getBusinessProfile(tenantId)
      .then((value) => { if (active) setProfile(value); })
      .catch(() => { if (active) setProfile(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId]);

  if (loading) return <p className="text-xs text-neutral-500">Loading business template readiness…</p>;
  if (!profile?.templateId) return <p className="text-xs text-neutral-500">No business template is configured for this workspace. Existing workspace data remains unchanged.</p>;

  const resolved = resolveBusinessTemplate(profile.templateId, profile.enabledModules);
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-neutral-500">Business template</p>
          <h2 className="mt-1 text-sm font-semibold">{resolved.template.label}</h2>
        </div>
        <span className="text-[10px] text-neutral-500">{resolved.enabledCapabilities.length} available · {resolved.unavailableCapabilities.length} planned</span>
      </div>
      <p className="mt-2 text-xs text-neutral-500">Planned workflows remain disabled until implementation and acceptance tests are complete.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {resolved.template.recommendedCapabilities.map((id) => (
          <span key={id} className={'rounded-full px-2 py-1 text-[10px] ' + (resolved.enabledCapabilities.includes(id) ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300')}>
            {id.replaceAll('_', ' ')} · {resolved.enabledCapabilities.includes(id) ? 'Available' : 'Planned'}
          </span>
        ))}
      </div>
    </section>
  );
}
