// FastTree's C globals and virtual filesystem belong to one inference. The
// caller terminates this worker after the run, including on cancellation.
self.onmessage = async ({ data: { fasta, nucleotide } }) => {
  const assets = new URL("../vendor/biowasm/fasttree/2.2.0/", self.location.href);
  try {
    importScripts(new URL("fasttree.js", assets).href);
    const diagnostics = [];
    const runtime = await Module({
      simd: false,
      locateFile: name => new URL(name, assets).href,
      printErr: line => diagnostics.push(line)
    });
    runtime.FS.writeFile("alignment.fa", fasta);
    self.postMessage({ phase: "running-fasttree" });
    const args = nucleotide ? ["-nt"] : [];
    const status = runtime.callMain([...args, "-nopr", "-out", "tree.nwk", "alignment.fa"]);
    if (status) throw new Error(diagnostics.slice(-3).join("\n") || `exit status ${status}`);
    const newick = runtime.FS.readFile("tree.nwk", { encoding: "utf8" }).trim();
    if (!newick.endsWith(";")) throw new Error("Incomplete Newick output.");
    self.postMessage({ newick, warnings: diagnostics.filter(line => /^(?:warning|ignored unknown character)/i.test(line)) });
  } catch (error) {
    self.postMessage({ error: `FastTree failed: ${error.message ?? error}` });
  }
};
