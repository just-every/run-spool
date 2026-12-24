import branding from '../../branding.json';
import { Band, DrawingCard } from './Band';
export function Free() {
  return <Band id="free" ornaments={['spools2']} title="Your errors." body={`Open source under the MIT licence. Try ${branding.name} on your own computer. Put it on your own Cloudflare account to catch your customers' errors and, with a mail provider, get alerts by email.`} note="You can also have all the source for free.">
    <DrawingCard title="MIT License"><p className="inner-box licence-line">Permission is hereby granted, <span className="mark nowrap">free of charge</span></p></DrawingCard>
  </Band>;
}
