# Jav's SyntaxMate

**Jav's SyntaxMate** is a lightweight, 100% offline **Manifest V3 Chrome Extension** that provides instant C++ STL, syntax, and DSA template autocomplete directly inside browser-based competitive programming editors.

---

## Features

- **100% Offline & Zero AI Overhead**: Powered by a local JSON syntax database (`database/cpp-syntax.json`) with no external API calls.
- **57 Topics & 229 Variations** across 5 categories:
  - **STL Containers**: `vector`, `array`, `string`, `pair`, `tuple`, `stack`, `queue`, `deque`, `priority_queue`, `list`, `forward_list`
  - **Associative Containers**: `map`, `unordered_map`, `multimap`, `set`, `unordered_set`, `multiset`
  - **STL Algorithms**: `sort`, `reverse`, `min`, `max`, `min_element`, `max_element`, `lower_bound`, `upper_bound`, `binary_search`, `accumulate`, `count`, `find`, `next_permutation`, `unique`, `distance`
  - **C++ Structures**: `for`, `rangefor`, `while`, `ifelse`, `switch`, `function`, `lambda`, `class`, `constructor`, `recursion`, `pointer`, `reference`, `iterator`
  - **DSA Templates**: Two pointers, sliding window, binary search, BFS, DFS, linked list, tree traversal, graph adjacency lists, prefix sums, frequency counting, custom comparators, and DP arrays
- **Multi-Editor Support**: Integrates with **Monaco**, **CodeMirror**, **Ace**, and standard `<textarea>` editors via a main-world page bridge (`adapters/page-bridge.js`).
- **Smart Context Suppression**:
  - Automatically pauses when the platform editor language is not set to C++.
  - Suppresses popups inside `//` line comments, `/* ... */` block comments, and string/character literals.
- **Placeholder Token Selection & Indentation**: Preserves current line indentation on multi-line snippets and highlights the placeholder token (such as `name` or `x`) after insertion.
- **Dashboard & Preferences**: Includes a popup dashboard (`popup.html`) with live tab status, searchable Syntax Library, category filters, and persistent settings (`chrome.storage`).

---

## Supported Platforms

- **LeetCode** (`leetcode.com`, `leetcode.cn`)
- **HackerRank** (`hackerrank.com`, `www.hackerrank.com`)
- **GeeksforGeeks** (`www.geeksforgeeks.org`, `practice.geeksforgeeks.org`)
- **Codeforces** (`codeforces.com`)

---

## Installation (Load Unpacked in Chrome)

1. Clone this repository:
   ```bash
   git clone https://github.com/javedakif7110-dot/Jav-s-SyntaxMate.git
   ```
2. Open Google Chrome and go to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the cloned `Jav-s-SyntaxMate` folder.
5. *(Optional)* Pin **Jav's SyntaxMate** to your Chrome toolbar to check tab status, browse the Syntax Library, or adjust settings.

---

## Usage & Keyboard Shortcuts

1. Open a coding problem on LeetCode, HackerRank, GeeksforGeeks, or Codeforces.
2. Make sure the editor language is set to **C++**.
3. Start typing a trigger or alias (e.g., `vec`, `stack`, `queue`, `map`, `set`, `sort`, `bfs`).

| Action | Shortcut |
| --- | --- |
| Navigate suggestions | `↑` / `↓` |
| Insert selected snippet | `Enter` or `Tab` *(configurable)* |
| Dismiss popup | `Esc` |

---

## Settings

Click the extension icon to configure:
- **Enable Autocomplete** (global toggle)
- **Popup Sounds** (default: OFF)
- **Popup Position**: `Near Cursor`, `Editor Top-Right`, or `Editor Bottom-Right`
- **Accept Shortcut**: `Enter or Tab`, `Enter only`, or `Tab only`
- **Minimum Trigger Length**: `1`, `2`, or `3` characters
- **Enabled Categories**: Toggle individual C++/STL/DSA categories on or off

---

## Project Structure

```text
├── manifest.json              # Chrome Extension Manifest V3 config
├── background.js              # Service worker & default settings management
├── popup.html / popup.css / popup.js  # Extension dashboard, library & settings UI
├── database/
│   └── cpp-syntax.json        # Offline C++ syntax & DSA template database
├── core/
│   ├── matcher.js             # Prefix/alias/subsequence matching & comment/string detection
│   ├── syntax-engine.js       # Modular database loader and search engine
│   └── insertion-engine.js    # Indentation-aware insertion & token selection helpers
├── adapters/
│   ├── page-bridge.js         # MAIN-world bridge for Monaco, CodeMirror & Ace APIs
│   ├── base-adapter.js        # Shared editor state & language detection logic
│   ├── leetcode.js
│   ├── hackerrank.js
│   ├── geeksforgeeks.js
│   └── codeforces.js
├── content/
│   ├── autocomplete.js        # Key handling & suggestion lifecycle controller
│   ├── popup-ui.js            # Floating suggestion popup renderer
│   └── content.js             # Content script entry point
├── styles/
│   └── autocomplete.css       # Dark developer theme for the suggestion popup
├── icons/                     # Extension icons (16x16, 48x48, 128x128)
└── tests/
    └── run_chrome_tests.py    # Headless Chrome DevTools Protocol integration test suite
```

---

## Running Local Tests

Requires Python 3 and Google Chrome installed:

```bash
python tests/run_chrome_tests.py
```

This launches Chrome against a local multi-editor test harness (mocked Monaco, CodeMirror 5, Ace, and `<textarea>`) to verify the popup dashboard, storage persistence, suggestion ranking, insertion, cursor selection, and comment/string/language suppression.
