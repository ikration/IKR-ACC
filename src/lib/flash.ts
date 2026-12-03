/** Appends ?ok= / ?err= to a path for one-off messages after a redirect. */
export function withMsg(path: string, kind: 'ok' | 'err', msg: string) {
  const [p, qs] = path.split('?');
  const sp = new URLSearchParams(qs || '');
  sp.delete('ok');
  sp.delete('err');
  sp.set(kind, msg.slice(0, 300));
  return `${p}?${sp.toString()}`;
}
