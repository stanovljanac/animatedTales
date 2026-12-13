// tests/map.test.mjs — geometrija mape bez Chrome-a: projekcija, spajanje okruga, granice.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { H, W, buildGroups, centroid, mapImage, projector, renderMap, ringArea, simplify } from '../tools/map.mjs';

const square = (name, x, y) => ({
  type: 'Feature', properties: { name },
  geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] },
});
// Tri kvadrata u nizu: A i B su „east", C je „west".
const ROW = [square('C', 10, 50), square('A', 11, 50), square('B', 12, 50)];
// Prstenovi manji od 6 px² se odbacuju kao šum, pa je stepen ovde 100 px.
const id = ([x, y]) => [x * 100, y * 100];

test('projector: centar pogleda je centar kadra, sever je gore, istok desno', () => {
  const p = projector({ lon: 13.4, lat: 52.5, km: 40 });
  const c = p([13.4, 52.5]);
  assert.ok(Math.abs(c[0] - W / 2) < 0.01 && Math.abs(c[1] - H / 2) < 0.01);
  assert.ok(p([13.4, 52.6])[1] < c[1]);
  assert.ok(p([13.5, 52.5])[0] > c[0]);
});

test('buildGroups: susedne oblasti iste grupe postaju jedan prsten, bez unutrašnje granice', () => {
  const { polygons, arcs } = buildGroups(ROW, 'name', { AB: ['A', 'B'], C: ['C'] }, id, 0);
  assert.equal(polygons.AB.length, 1);
  assert.equal(Math.abs(ringArea(polygons.AB[0])), 20000);
  assert.equal(arcs.filter((a) => a.groups.length === 2).length, 1);
});

test('buildGroups: oblast koje nema u podacima je greška', () => {
  assert.throws(() => buildGroups(ROW, 'name', { X: ['Nema'] }, id, 0), /Nema/);
});

test('simplify: prava linija ostaje na krajnjim tačkama', () => {
  assert.deepEqual(simplify([[0, 0], [1, 0.01], [2, 0]], 0.1), [[0, 0], [2, 0]]);
});

test('centroid: težište kvadrata', () => {
  assert.deepEqual(centroid([[0, 0], [2, 0], [2, 2], [0, 2]]), [1, 1]);
});

test('renderMap: geo.json nosi oblasti, granicu strana i tačke u udelima kadra', () => {
  const spec = {
    view: { lon: 11.5, lat: 50.5, km: 400 },
    points: { mesto: [11.5, 50.5] },
    layers: [{
      type: 'groups', source: 's', key: 'name', groups: { A: ['A'], B: ['B'], C: ['C'] },
      sides: { east: ['A', 'B'], west: ['C'] }, border_id: 'granica',
    }],
  };
  const { html, geo } = renderMap(spec, () => ROW);
  assert.match(html, /<svg/);
  assert.deepEqual(Object.keys(geo.areas).sort(), ['A', 'B', 'C']);
  assert.equal(geo.lines.granica.length, 1);
  assert.deepEqual(geo.points.mesto, [0.5, 0.5]);
  const [x, y] = geo.areas.A.center;
  assert.ok(x > 0 && x < 1 && y > 0 && y < 1);
});

test('mapImage: mapa ide pravo u kadar koji čita montaža, bez druge kopije', () => {
  assert.equal(mapImage('episodes/x', '13').replace(/\\/g, '/'), 'episodes/x/shots/shot13.jpeg');
});
