// Yandex uses lat,lon and a tilde. 2GIS uses lon,lat and a pipe.
export function twoGisRoute(yandex) {
  const mode = {pd:'pedestrian', auto:'car', mt:'bus', bc:'bicycle'}[yandex.searchParams.get('rtt')];
  const stops = (yandex.searchParams.get('rtext') || '').split('~');
  if (!mode || stops.length < 2) return '';
  const points = [];
  for (const stop of stops) {
    const match = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(stop);
    if (!match || Math.abs(Number(match[1])) > 90 || Math.abs(Number(match[2])) > 180) return '';
    points.push(match[2]+','+match[1]);
  }
  return 'https://2gis.by/minsk/directions/tab/'+mode+'/points/'+points.join('%7C');
}
