import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_TEMPLATES, getTemplateById, getTemplatesBySubject } from '@teacher-gen/shared';

test('classroom template catalog has unique, complete entries for every subject', () => {
  const ids = GAME_TEMPLATES.map((template) => template.id);
  assert.equal(new Set(ids).size, ids.length, 'template IDs must be unique');
  assert.equal(GAME_TEMPLATES.length, 61);

  for (const subject of ['数学', '语文', '英语', '科学', '通用']) {
    const templates = getTemplatesBySubject(subject);
    assert.ok(templates.length >= 8, `${subject} should have a useful selection`);
    assert.ok(templates.every((template) => template.subject === subject));
  }

  for (const template of GAME_TEMPLATES) {
    assert.ok(template.name.trim());
    assert.ok(template.tagline.trim());
    assert.ok(template.defaultPrompt.length >= 40, `${template.id} needs an actionable prompt`);
    assert.ok(template.blueprint.length >= 80, `${template.id} needs generation guidance`);
    assert.ok(template.highlights.length >= 2);
    assert.ok(getTemplateById(template.id));
  }
});

test('subject-filtered template selection falls back to the full catalog for an unknown subject', () => {
  assert.deepEqual(getTemplatesBySubject('未知学科'), GAME_TEMPLATES);
  assert.deepEqual(getTemplatesBySubject(''), GAME_TEMPLATES);
});
