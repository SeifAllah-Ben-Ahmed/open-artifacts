# Where the numbers come from

## What can be live

What one query can't do, several datasets can, joined in a `dash.calc`. Before one call uses another's answer, read `reference/dependent-calls.md`. An answer too big for the connector or the page is refused or cut short, so aggregate at the connector. Your own arithmetic can go in the query or a calc. A sender, date, label or status is data. Two things can't be live: your own reading of text, such as sorting, scoring or summing it up, and answers from a tool that only your session has. Only the owner's own page runs live queries, unless the owner shares a connector's access (`reference/sharing.md`), so if people the dashboard is shared with need its numbers, say so and let the person choose. If what you hand over isn't live, tell the person and why, since nothing else will.

## Connectors

When a service offers a catalog of certified queries, check the metric, grain, filters and period before
using an entry. Ask the person to connect that service if necessary. If the catalog is unavailable, fails
or has no suitable entry, work from a source you can inspect and identify any independently calculated
figures. Only the connector can vouch for its result. Never label your own approximation certified.

For a filter within query text, include the delimiters the tool expects. In a `kind: "call"` dataset,
`args: {query: "SELECT * FROM trips WHERE region = '{{region}}'"}` can use
`rules: {region: {type: "string", enum: ["North", "South"], description: "Operating area"}}`.
The rule sits beside `args`. A whole argument keeps its value's type. A legacy `kind: "query"` source on
a recognized SQL tool can supply its own quoted literals. Check the stored kind before editing. When
converting it, review every quote and placeholder, including backslashes and doubled quote characters.
The filter guide in `reference/features.md` explains the allowed rules.

A live query's `connector` is the name of an MCP server the owner set up for open artifacts, a key of `mcpServers` in `~/.agents/open-artifacts/connectors.json` (or the file `$OPEN_ARTIFACTS_CONNECTORS` names, or `connectors.json` in `$OPEN_ARTIFACTS_HOME`). A server there is either a command this computer runs (`command`, `args`, `env`) or an address (`url`, `headers`), and `"disabled": true` keeps one listed but off. The file is read again when it changes. The page calls it through the host, on the owner's computer, with whatever access that server is set up with. Only the owner's own page reaches it: a page opened from a share link shows "Live data isn't available in this view." instead, unless the owner picked *Your access* for that connector in Sources, which lets everyone's page load the datasets' own calls, as written, with the owner's access. Read only the names in that file. Its `env` and `headers` hold keys and tokens: never copy, show or write them anywhere, and never put one in a dataset.

The tools your own session has are another matter: they are how you explore the data and test a call, and the page can't reach them. A call is live only on a server of the same name in `connectors.json` that offers the same tool. So before you write a dataset on a connector, check that its name is in the file. If it isn't, or the file isn't there, the person adds it: say which server and why, in terms of what they asked for ("Your deals are in HubSpot: add its MCP server to your open-artifacts connectors, and the dashboard can read them live."). They add the server and its credentials themselves; you never write the file. Going on without it is their choice, so ask before you use other data. When they say it is done, write the dataset; the page loads it on its next run. One table refused says nothing of the rest of its connector: name it, and who could grant access to it.

When more queries wait than a connector runs at once, `data-fetchpriority`, as in HTML, on a mark or around it, says which go first: `"high"` on the few numbers a reader looks at first, `"low"` on a large detail table. With room for everything it does nothing. Sources marked only inside something `hidden`, with no `"high"`, wait for every source that shows.

## Published copies

On a cloud host the page reads, in place of a live call, the answer the owner's linked computer saved for exactly that call (`data/live/answers/<id>`, status in `data/live`); see `reference/sharing.md` for when it refreshes. A dataset with `"snapshot": false` (beside `source`, `false` only) is never saved there. An answer over 256 KB fails that query by name and keeps its last rows, so a query meant for a published dashboard asks only for what the page shows. A loader's own `call(...)` is not replayed there: put such a call in a dataset of its own if published readers need it. A connector's shared access stays on the owner's computer and doesn't reach a published copy.

## How fresh

`updates` in `dash/settings` is the Refresh data menu: how old a result may be when someone opens the page, as `viewed`, `5min`, `hour`, `day`, `week` or a number of minutes, and any other word means `viewed`. If the person says how fresh it must be, `update` it with a number. No reader's browser keeps an answer longer than seven days, whatever the pick. Nothing runs on a timer: a query runs only in a page someone has open.

## Older forms

An old `kind: "rows"` source shows "Didn't load": attach its rows as a JSON file. `kind: "query"` is an older form that writes the quotes and reads the answer itself. It still works if left alone. When you change its `args`, rewrite it as `"call"`, with its own quoting and rules, and a loader unless its answer is plain rows.

## What readers see in Sources

Each source's title and description, with a button beside the title that opens its `link` when it has one (and, for a query whose answer was certified, a line saying so), then, folded, Query (its arguments, with each filter's value now), Transform (the loader's code) and Result (its rows, with the number they clicked lit, and `meta`). A calculation has Formula (its inputs and code) and Result, a file has File, after Code where its `meta` holds any.
