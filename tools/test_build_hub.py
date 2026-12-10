import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tools import build_pages


class HubBuildTest(unittest.TestCase):
    def test_grid_replacement_preserves_enclosing_wrap_and_adjacent_markup(self):
        original = ('<main><section><div class="wrap"><div class="g-grid">'
                    '<article><div>old card</div></article></div></div></section></main>')
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'hindu.html'
            path.write_text(original, encoding='utf-8')
            with patch.object(build_pages, 'OUT', Path(tmp) / 'hindu'):
                build_pages.replace_grid('hindu.html', '<article><div>new card</div></article>', sub='')
            self.assertEqual(path.read_text(encoding='utf-8'), original.replace('old card', 'new card'))

    def test_unexpected_grid_structure_is_left_untouched(self):
        original = '<div class="g-grid"><div>unknown</div></div>'
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'hindu.html'
            path.write_text(original, encoding='utf-8')
            with patch.object(build_pages, 'OUT', Path(tmp) / 'hindu'):
                build_pages.replace_grid('hindu.html', '<article>new</article>', sub='')
            self.assertEqual(path.read_text(encoding='utf-8'), original)

    def test_gita_card_uses_total_not_translated_count(self):
        card = build_pages.gita_hub_card({'total': 701, 'withBn': 700, 'chapters': [None] * 18})
        self.assertIn('৭০১ শ্লোক · ১৮ অধ্যায়', card)
        self.assertNotIn('৭০০ শ্লোক', card)


if __name__ == '__main__':
    unittest.main()
