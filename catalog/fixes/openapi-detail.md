---
rule: openapi-detail
description: Use when operations in an OpenAPI document lack an id, a description, or the schema of a parameter or response.
applies: Sites that publish an OpenAPI document.
needs: files
---

# OpenAPI operations are described in full

## Fix

1. Find what writes the document. If a generator does, make every change in its source: the annotations, types or comments of the code. A change in the output is lost at the next build.
1. Run the check below to list the gaps. Start with the operations that people use most.
1. Give each operation an `operationId`, unique in the document, that says what it does, such as `listOrders`. Do not rename one that exists: generated clients use it as the name of a function. If the generator derives it from a file or a line number, set it by hand once.
1. Write a `summary` or `description` that explains the operation and the situations it is for. State side effects, such as an email that is sent. Read the code first, and ask the owner where it is not clear.
1. Give each parameter a `schema` with its type, and add the real limits: allowed values, format, minimum and maximum. Take them from the validation in the code.
1. Describe the successful response, and give its JSON or XML content a `schema`. A `204` has no body and needs none. Add the errors that the API really returns.
1. Put a schema that several operations share in `components/schemas`, and refer to it.
1. Use made-up values in examples, never real customer data or a key.
1. Describe what the API does today. If the code and the wish differ, tell the owner, and do not document the wish.

## Check it worked

```sh
curl -sSfL https://example.com/openapi.json | python3 -c '
import json,sys
d=json.load(sys.stdin); seen=set()
def g(x):
    while isinstance(x,dict) and str(x.get("$ref","")).startswith("#/"):
        y=d
        for k in x["$ref"][2:].split("/"): y=y[k.replace("~1","/").replace("~0","~")]
        x=y
    return x
bare=lambda x: not {"schema","content","$ref"} & set(x)
for p,i in d["paths"].items():
    i=g(i)
    for m in "get put post delete patch head options trace query".split():
        o=i.get(m)
        if o is None: continue
        n=o.get("operationId"); w=[]
        if not n or n in seen: w.append("a unique operationId")
        seen.add(n)
        if not (o.get("summary") or o.get("description")): w.append("a description")
        w+=["a schema for "+q["name"] for q in map(g,i.get("parameters",[])+o.get("parameters",[])) if bare(q)]
        r=o.get("responses",{})
        if not any(s[0] in "23d" for s in r): w.append("a success response")
        w+=["a schema for "+s for s,v in r.items() if s[0]=="2" for t,c in g(v).get("content",{}).items() if ("json" in t or "xml" in t) and bare(c)]
        print(m.upper(),p,"lacks "+", ".join(w) if w else "ok")'
```

Each line ends with `ok`. It is for OpenAPI 3 in JSON, not for Swagger 2.0. For a YAML document, run it on a JSON copy from the build.

## What we did here

Not done here: the project site has no API, so there is no document. The steps above are not tested here.
