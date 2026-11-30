// Families name events with their own article, in English or in another language. These fail if the
// site puts a second one in front, as in "Coming to the Our Wedding Ceremony?" or "the La Ceremonia".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { theEvent } from '../src/components/event-title.ts';

test('a title with its own English article or "our" gets no second one, in lower case mid-sentence', () => {
  assert.equal(theEvent('Our Wedding Ceremony'), 'our Wedding Ceremony');
  assert.equal(theEvent('Our Wedding Ceremony', true), 'Our Wedding Ceremony');
  assert.equal(theEvent('A Shabbat Dinner'), 'a Shabbat Dinner');
  assert.equal(theEvent('An Evening Together', true), 'An Evening Together');
  assert.equal(theEvent('My Bat Mitzvah Party'), 'my Bat Mitzvah Party');
  assert.equal(theEvent('Your Farewell Brunch'), 'your Farewell Brunch');
  assert.equal(theEvent('Their Engagement Party'), 'their Engagement Party');
});

test('a title with another language\'s own article stays as the hosts wrote it', () => {
  assert.equal(theEvent('La Ceremonia'), 'La Ceremonia');
  assert.equal(theEvent('El Banquete'), 'El Banquete');
  assert.equal(theEvent('Le Dîner'), 'Le Dîner');
  assert.equal(theEvent('Der Polterabend'), 'Der Polterabend');
  assert.equal(theEvent('L’Apéro'), 'L’Apéro');
  assert.equal(theEvent('la fiesta', true), 'La fiesta');
  assert.equal(theEvent('O Casamento'), 'O Casamento');
  assert.equal(theEvent('Os Noivos'), 'Os Noivos');
  assert.equal(theEvent('As Bodas'), 'As Bodas');
  assert.equal(theEvent('De Bruiloft'), 'De Bruiloft');
  assert.equal(theEvent('Het Feest'), 'Het Feest');
});

test('a Hebrew L’Chaim or Le Chaim is a name, not a French article, so it still gets "the"', () => {
  assert.equal(theEvent('L’Chaim Kiddush'), 'the L’Chaim Kiddush');
  assert.equal(theEvent("L'Chaim Toast"), "the L'Chaim Toast");
  assert.equal(theEvent('Le Chaim Toast'), 'the Le Chaim Toast');
  assert.equal(theEvent('LeChaim Reception', true), 'The LeChaim Reception');
  // A French title that starts the same way keeps its own article.
  assert.equal(theEvent('Le Champagne'), 'Le Champagne');
  assert.equal(theEvent('L’Apéro', true), 'L’Apéro');
});

test('a word that only starts like an article still gets "the"', () => {
  assert.equal(theEvent('Afternoon Tea'), 'the Afternoon Tea');
  assert.equal(theEvent('Another Toast'), 'the Another Toast');
  assert.equal(theEvent('Ours Bowling Night'), 'the Ours Bowling Night');
  assert.equal(theEvent('Lake Picnic'), 'the Lake Picnic');
  assert.equal(theEvent('Delicatessen Lunch', true), 'The Delicatessen Lunch');
});
