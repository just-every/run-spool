# Project grouping rules

In project Settings, preview stack and fingerprint rules, then save them for later native JavaScript/Python/Go and Sentry intake. The preview walks every retained event; native and Sentry occurrences receive projected destinations, while imported history keeps its source grouping. Saving never moves existing occurrences. Use the issue's explicit split/merge preview and apply/undo controls for retained corrections.

<details>
<summary>Details</summary>

Without a rule, an error from a Sentry SDK is known by its exception types and by the file and function of each frame of your own code. The line number does not count, so code that moves down a file keeps its issue. In the function that failed, the text of the failing line counts when the SDK sent it: two different faults of one type in one function are two issues, and changing that line starts a new one. Without the text they are one issue, so a new fault there does not alert by itself. A frame without a real function name (an anonymous function, or a name of one or two letters in a minified file) is known by the text of its line, or by the line number when the SDK sent no text. Such an error can become a new issue after a deployment. The native SDKs for JavaScript, Python and Go know an error by one frame only, and there the line number counts.

What only names the release does not count either: a folder under `releases/`, a folder such as `builds/3f9c2ab` or `deploys/v1.4.2`, a folder named by a whole commit, and the content hash in a bundle's name. An error without a stack is known by its message, without the ids and numbers in it: `Order 70012 not found` and `Order 70025 not found` are one issue. Quoted words, numbers in square brackets, codes after words such as `code` or `SQLSTATE`, and numbers from 100 to 599 stay, because they often are the fault: 404 is not 500.

Up to 0.7.84 every line number counted, and so did ids in a message. An issue from then keeps its number, owner, notes and state, and the next error from the same code joins it on whatever line it now is. When one function already had several issues, each keeps the errors from its own lines. Errors from a new line with the same text, or without any, join one of them: an issue that still receives errors before one that had stopped, an open one before a resolved or archived one.

Stack rules run in order. Match `stack.abs_path`, `stack.module`, `stack.package`, `stack.function` or `family`, then apply one or more of `+app`, `-app`, `+group`, `-group`. Only `*` is a wildcard. Combine matchers with spaces; quote patterns containing spaces. Prefix a matcher with `!` to negate it. Later matching actions override earlier actions. A hidden Python traceback frame never contributes, including after `+group`.

```
stack.module:vendor.* -app
stack.function:report_wrapper -group
family:python stack.abs_path:/app/checkout/* +app
```

Fingerprint rules match any exception in the chain, message, level, logger, SDK name, platform family or tag. The first match takes precedence over the SDK fingerprint. Values after `->` are comma-separated. `{{ default }}` includes the normal chain/stack/message grouping basis; `{{ error.type }}`, `{{ error.value }}`, `{{ message }}`, `{{ level }}` and `{{ logger }}` substitute the first nonempty matching field. Unknown matchers, actions and substitutions are refused rather than ignored. Each kind allows 50 rules and 1,000 characters of sanitized text, so spend them on the errors that split most.

```
error.type:KeyError tags.tenant:cedar -> checkout-account
logger:payments level:error -> payments, {{ default }}
```

Event grouping information explains the contributing frames and matched rules used for that event. Library frames collapse in the event view while the original evidence remains intact. Later policy edits do not rewrite that explanation.

</details>
