import { expect } from "chai";

import { mediawikiTarget } from "../src/le-mediawiki.js";

describe("mediawikiTarget (wp/gw id access)", () => {

    it("title only (no id) -> legacy titleValue", () => {
        expect(mediawikiTarget({ ref: "Webtrees" })).to.deep.equal({ idish: false, titleValue: "Webtrees" });
    });

    it("title containing | is joined (no id)", () => {
        expect(mediawikiTarget({ ref: "Foo|Bar" })).to.deep.equal({ idish: false, titleValue: "Foo|Bar" });
    });

    it("curid only -> idish, query + label", () => {
        expect(mediawikiTarget({ ref: "curid:1234" })).to.deep.equal({
            idish: true, title: "", query: "curid=1234", label: "curid=1234"
        });
    });

    it("title + curid -> title kept, url-ignored title", () => {
        expect(mediawikiTarget({ ref: "Webtrees|curid:1234" })).to.deep.equal({
            idish: true, title: "Webtrees", query: "curid=1234", label: "Webtrees"
        });
    });

    it("title with | + curid -> title joined", () => {
        expect(mediawikiTarget({ ref: "Foo|Bar|curid:1234" })).to.deep.equal({
            idish: true, title: "Foo|Bar", query: "curid=1234", label: "Foo|Bar"
        });
    });

    it("title with / + curid", () => {
        expect(mediawikiTarget({ ref: "Sub/Page|curid:1234" })).to.deep.equal({
            idish: true, title: "Sub/Page", query: "curid=1234", label: "Sub/Page"
        });
    });

    it("curid + oldid -> combined query, label = params", () => {
        expect(mediawikiTarget({ ref: "curid:1234|oldid:999" })).to.deep.equal({
            idish: true, title: "", query: "curid=1234&oldid=999", label: "curid=1234, oldid=999"
        });
    });

    it("title + oldid only", () => {
        expect(mediawikiTarget({ ref: "Berlin|oldid:999" })).to.deep.equal({
            idish: true, title: "Berlin", query: "oldid=999", label: "Berlin"
        });
    });

    it("diff single revision", () => {
        expect(mediawikiTarget({ ref: "diff:555" })).to.deep.equal({
            idish: true, title: "", query: "diff=555", label: "diff=555"
        });
    });

    it("diff pair uses %7C", () => {
        expect(mediawikiTarget({ ref: "diff:111.222" })).to.deep.equal({
            idish: true, title: "", query: "diff=111%7C222", label: "diff=111.222"
        });
    });

    it("trims surrounding whitespace", () => {
        expect(mediawikiTarget({ ref: "  curid:1234  " })).to.deep.equal({
            idish: true, title: "", query: "curid=1234", label: "curid=1234"
        });
    });

    it("invalid curid value -> null", () => {
        expect(mediawikiTarget({ ref: "curid:abc" })).to.equal(null);
    });

    it("invalid oldid value -> null", () => {
        expect(mediawikiTarget({ ref: "oldid:1.2" })).to.equal(null);
    });

    it("invalid diff value (three parts) -> null", () => {
        expect(mediawikiTarget({ ref: "diff:1.2.3" })).to.equal(null);
    });

    it("empty ref -> null", () => {
        expect(mediawikiTarget({ ref: "" })).to.equal(null);
        expect(mediawikiTarget({ ref: "   " })).to.equal(null);
    });

    it("missing ref -> null", () => {
        expect(mediawikiTarget({})).to.equal(null);
    });
});
