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
// which folder each table goes in
const FOLDERS = {
  'Student info': ['student_devices', 'identity_verification_requests', 'id_scan_texts', 'registered_courses', 'student_courses'],
  'Lecturer info': ['lecturer_courses'],
  'Attendance': ['attendance_sessions', 'attendance_records', 'attendance_attempts', 'offline_tries', 'excuses'],
  'Reported problems': ['problem_reports'],
  'Courses and departments': ['universities', 'faculties', 'departments', 'courses'],
  'Announcements and timetable': ['announcements', 'timetable'],
  'Settings': ['app_settings', 'app_releases'],
  'History': ['change_history', 'admin_action_log'],
  'Login accounts': ['login_accounts']
};
const ROLES = {student: 'Student info', lecturer: 'Lecturer info', admin: 'Admin info', owner: 'Admin info'};

// a spreadsheet copy that opens in Google Sheets; the leading quote stops text being run as a formula
function csv(rows) {
  const keys = Object.keys(rows[0]);
  const cell = v => {
    let s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  return [keys.join(',')].concat(rows.map(r => keys.map(k => cell(r[k])).join(','))).join('\\n');
}
function backup() {
  const props = PropertiesService.getScriptProperties();
  const started = new Date();
  const zone = 'Africa/Lagos';
  const day = Utilities.formatDate(started, zone, 'yyyy-MM-dd');
  const time = Utilities.formatDate(started, zone, 'HHmm');
  const root = folder(DriveApp.getRootFolder(), 'RUNATTEND Backups');
  const full = props.getProperty('fullDay') !== day;
  const last = props.getProperty('lastRun');
  const since = last ? new Date(new Date(last).getTime() - 10 * 60000).toISOString() : null;
  const dayFolders = {};
  const into = category => dayFolders[category] || (dayFolders[category] = folder(folder(root, category), day));
  const save = (category, name, data) => {
    into(category).createFile(time + ' ' + name + '.json', JSON.stringify(data), 'application/json');
    if (Array.isArray(data)) into(category).createFile(time + ' ' + name + '.csv', csv(data), 'text/csv');
  };
  // a place for the files you add by hand (server functions, signing key)
  folder(root, 'Server and keys');

  call({action: 'tables'}).tables.forEach(t => {
    // once a day everything; every other hour, small tables in full and only new rows of large ones
    const small = t.rows <= 2000;
    if (!full && !small && !t.dated) return;
    const from = full || small ? null : since;
    const category = Object.keys(FOLDERS).find(f => FOLDERS[f].indexOf(t.name) >= 0) || 'Other';
    for (let offset = 0, part = 1; ; offset += 2000, part++) {
      const rows = call({action: 'page', table: t.name, since: from, offset: offset}).rows;
      const label = (from ? ' new' : '') + (part > 1 ? ' part ' + part : '');
      if (rows.length && t.name === 'profiles') {
        Object.keys(ROLES).forEach(role => {
          const some = rows.filter(r => r.role === role);
          if (some.length) save(ROLES[role], role + ' accounts' + label, some);
        });
      } else if (rows.length) save(category, t.name + label, rows);
      if (rows.length < 2000) break;
    }
  });
  if (full) {
    save('Database structure', 'database structure', call({action: 'page', table: 'database_structure'}).rows);
    ['Runattend-app', 'Runattend-admin', 'Runattend-control'].forEach(repo => {
      const r = UrlFetchApp.fetch('https://github.com/olamiposiip-prog/' + repo + '/archive/refs/heads/main.zip', {muteHttpExceptions: true});
      // only works while the repository is public
      if (r.getResponseCode() === 200) into('App code').createFile(r.getBlob().setName(repo + ' code.zip'));
    });
    props.setProperty('fullDay', day);
  }
  props.setProperty('lastRun', started.toISOString());
  call({action: 'done'});

  // keep 30 days
  const oldest = Utilities.formatDate(new Date(started.getTime() - 30 * 86400000), zone, 'yyyy-MM-dd');
  const categories = root.getFolders();
  while (categories.hasNext()) {
    const days = categories.next().getFolders();
    while (days.hasNext()) {
      const d = days.next();
      if (/^\\d{4}-\\d{2}-\\d{2}$/.test(d.getName()) && d.getName() < oldest) d.setTrashed(true);
    }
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
