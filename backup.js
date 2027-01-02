/* Hourly backup to the owner's Google Drive, run by a Google Apps Script that the owner creates */
import {supabase,h,note,title,button,rows,when} from './common.js';

const ENDPOINT='https://exjnnxwnyqbadkumipye.supabase.co/functions/v1/backup-export';

export const script=key=>`// RUNATTEND hourly backup. Keep this script private: the key below can read all your data.
const URL = '${ENDPOINT}';
const KEY = '${key}';

function call(body) {
  const r = UrlFetchApp.fetch(URL, {method: 'post', contentType: 'application/json',
    headers: {'x-backup-key': KEY}, payload: JSON.stringify(body), muteHttpExceptions: true});
  if (r.getResponseCode() !== 200) throw new Error('Backup failed: ' + r.getContentText());
  return JSON.parse(r.getContentText());
}
function folder(parent, name) {
  const found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}
function backup() {
  const props = PropertiesService.getScriptProperties();
  const started = new Date();
  const zone = 'Africa/Lagos';
  const day = Utilities.formatDate(started, zone, 'yyyy-MM-dd');
  const time = Utilities.formatDate(started, zone, 'HHmm');
  const root = folder(DriveApp.getRootFolder(), 'RUNATTEND Backups');
  const today = folder(root, day);
  const full = props.getProperty('fullDay') !== day;
  const last = props.getProperty('lastRun');
  const since = last ? new Date(new Date(last).getTime() - 10 * 60000).toISOString() : null;
  const save = (name, data) => today.createFile(time + ' ' + name + '.json', JSON.stringify(data), 'application/json');

  call({action: 'tables'}).tables.forEach(t => {
    // once a day everything; every other hour, small tables in full and only new rows of large ones
    const small = t.rows <= 2000;
    if (!full && !small && !t.dated) return;
    const from = full || small ? null : since;
    for (let offset = 0, part = 1; ; offset += 2000, part++) {
      const rows = call({action: 'page', table: t.name, since: from, offset: offset}).rows;
      if (rows.length) save(t.name + (from ? ' new' : '') + (part > 1 ? ' part ' + part : ''), rows);
      if (rows.length < 2000) break;
    }
  });
  if (full) {
    save('database structure', call({action: 'page', table: 'database_structure'}).rows);
    ['Runattend-app', 'Runattend-admin', 'Runattend-control'].forEach(repo => {
      const r = UrlFetchApp.fetch('https://github.com/olamiposiip-prog/' + repo + '/archive/refs/heads/main.zip', {muteHttpExceptions: true});
      // only works while the repository is public
      if (r.getResponseCode() === 200) today.createFile(r.getBlob().setName(repo + ' code.zip'));
    });
    props.setProperty('fullDay', day);
  }
  props.setProperty('lastRun', started.toISOString());
  call({action: 'done'});

  // keep 30 days
  const oldest = Utilities.formatDate(new Date(started.getTime() - 30 * 86400000), zone, 'yyyy-MM-dd');
  const days = root.getFolders();
  while (days.hasNext()) {
    const d = days.next();
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(d.getName()) && d.getName() < oldest) d.setTrashed(true);
  }
}
// run this one once
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  backup();
  ScriptApp.newTrigger('backup').timeBased().everyHours(1).create();
}
`;

export async function backupTab(area){
  const out=h('div'),last=await rows(supabase.rpc('backup_status'));
  area.append(title('Backup to Google Drive'),note(last?'Last backup: '+when(last):'No backup has run yet.'),
    h('p',{textContent:'This makes a small script that you add to your own Google account. Making a new one stops the old one from working.'}),
    button('Make my backup script',async()=>{
      if(!confirm('Make a new backup script? Any old script will stop working.'))return;
      const key=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(b=>b.toString(16).padStart(2,'0')).join('');
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))).map(b=>b.toString(16).padStart(2,'0')).join('');
      await rows(supabase.rpc('set_backup_key',{p_hash:hash}));
      const code=script(key),box=h('textarea',{value:code,rows:8,readOnly:true});
      out.replaceChildren(note('Copy this now. It is shown only once. Never send it to anyone.','error'),box,
        button('Copy script',async()=>{try{await navigator.clipboard.writeText(code)}catch{box.select();document.execCommand('copy')}alert('Copied.')}),
        h('a',{href:'https://script.google.com/home/projects/create',target:'_blank',rel:'noopener',textContent:'Open Google Apps Script'}));
    }),out);
}
