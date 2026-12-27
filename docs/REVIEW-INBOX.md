# Owner review inbox

In **Issues**, type `review:pending` into **Search issues** or use **Filters → Details → Show pending review**. Combine it with a short ID or `environment:production`. The count covers matching issues on every page. A status filter can hide a pending review.

**Viewed here** means this browser loaded evidence for the current alert. **Alert reviewed** means the latest new or regression alert has a recorded review. An ordinary repeat leaves that review in place, even if the message changes. A fresh regression returns the issue to pending. Review does not certify that anyone inspected a particular occurrence. To check the latest receipt, clear the event filters and choose **All Events → Latest**.

Select a row or use **Filters → Select this page**. Under **Bulk action**, choose **Mark reviewed**, then **Preview triage**. Apply records the reviewed alert and an audited action together. It changes no status, resolution, issue revision, occurrence, grouping or assignment. A changed issue, new occurrence, regression or competing review invalidates the preview for the whole selection. Preview again after a conflict. Repeating review for an already reviewed alert changes nothing.

**Filters → Save current view** stores the query, status, release, sort and optional assignee filter. Older views without an assignee filter mean **Anyone**. Each project can have up to 25 owner views. They carry no title, reviewer identity, selected rows or page position. To return to the original query after editing, choose it again under **Saved views**. **Copy search link** captures the current filters and order. Opening the link requires access to the project. Shared team views and searches by identity such as `user.email` are unavailable.

Review boundaries and saved queries travel in private archives and validated restores and are deleted by project and installation-owner erasure. Saved views and review actions are audited. See [Investigating an issue](triage.md) for status, release and count examples.
