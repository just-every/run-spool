import branding from '../../branding.json';
import { Band, DrawingCard } from './Band';
// Copies Archive and restore in Settings (src/ui/workbench/ArchiveSettings.tsx).
export function Archive() {
  return <Band id="archive" drawingOrnaments={['bundle']} title="Take it all with you." body={`Export your errors, settings and source maps to one file. Restore it into a fresh copy of ${branding.name}, on any computer, then create new keys.`}>
    <DrawingCard title="Archive and restore"><span className="highlight-button drawn-button">Download private archive</span></DrawingCard>
  </Band>;
}
