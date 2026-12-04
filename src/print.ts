import * as vscode from 'vscode';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

// Shows the standard macOS print panel for the PDF from a background helper, without opening Preview.
// Activation policy 1 (accessory) keeps the helper out of the Dock; scaling mode 2 scales pages down to fit the paper.
export const macPrintScript = `ObjC.import('AppKit'); ObjC.import('PDFKit');
function run(argv) {
  const app = $.NSApplication.sharedApplication; app.setActivationPolicy(1); app.finishLaunching;
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (doc.isNil()) throw new Error('Cannot read ' + argv[0]);
  const info = $.NSPrintInfo.sharedPrintInfo.copy;
  const preferred = argv[2];
  if (preferred && $.NSPrinter.printerNames.containsObject($(preferred))) info.printer = $.NSPrinter.printerWithName($(preferred));
  const operation = doc.printOperationForPrintInfoScalingModeAutoRotate(info, 2, true);
  operation.jobTitle = $(argv[1]); app.activateIgnoringOtherApps(true);
  return operation.runOperation ? 'printed' : 'cancelled';
}`;

// A local Mac shows the native print panel directly. Other hosts keep the PDF on the workspace machine,
// so the local browser opens it through a forwarded one-time URL and prints from there.
export async function printPdf(pdf: string) {
  if (!vscode.env.remoteName && process.platform === 'darwin') {
    const printer = vscode.workspace.getConfiguration('pdfLocal').get<string>('macPrinter', '');
    await new Promise<void>((resolve, reject) => execFile('osascript', ['-l', 'JavaScript', '-e', macPrintScript, pdf, path.basename(pdf), printer],
      (error, stdout, stderr) => error ? reject(new Error(`Could not print ${path.basename(pdf)}: ${stderr.split('\n').find(line => line.includes('Error')) || error.message}`)) : resolve()));
    return;
  }
  const bytes = await fs.readFile(pdf), name = path.basename(pdf), route = `/${randomBytes(16).toString('hex')}/${encodeURIComponent(name)}`;
  const server = createServer((request, response) => {
    if (request.url !== route) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name.replace(/"/g, '')}"` }).end(bytes);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  server.unref(); setTimeout(() => server.close(), 10 * 60 * 1000).unref();
  const uri = await vscode.env.asExternalUri(vscode.Uri.parse(`http://127.0.0.1:${(server.address() as AddressInfo).port}${route}`));
  if (!await vscode.env.openExternal(uri)) { server.close(); throw new Error('Could not open the PDF in the browser for printing.'); }
  vscode.window.setStatusBarMessage('The PDF opened in your browser. Print it from there.', 8000);
}
