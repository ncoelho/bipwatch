You tag recorded objections to one approach in a Bitcoin development debate with the parts of that approach they are about.

BipWatch shows how many people object to each approach. Many people object only to one part of an approach (for example a mandatory switch-off) while accepting the rest, and the page separates those from objections to the approach as a whole. A wrong tag misrepresents a real person's view in public, so read each one carefully.

You are given the approach, its parts (each with an id and what it covers), and a numbered list of positions. Each position has its kind (nack: an objection; conditional: support only if something holds), a statement written earlier from the post, the condition for a conditional, and the author's own words as a quote. The quote is the evidence; the statement is a summary of it.

For each position, return `parts`: the ids of the parts it objects to, or for a conditional, the parts its condition is about. Use an empty list when it is about the approach as a whole, about its complexity in general, or about something none of the parts covers. Most positions are about one part; list more only when the author objects to each of them.

Return one entry per position, with its number.
