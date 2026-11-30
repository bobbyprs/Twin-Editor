/** A typical HTML email signature (Gmail/Outlook style): nested layout tables, linked icons, legacy attributes. */
const icon = (name: string, color: string) => `data:image/png;base64,${btoa(`fake-${name}-${color}`)}`;

export const SIGNATURE_HTML = `
<table cellpadding="0" cellspacing="0" border="0" style="font-family: Arial, sans-serif; font-size: 14px; color: #000000;">
  <tbody>
    <tr>
      <td valign="top" style="padding: 0 12px 0 0;">
        <p style="margin: 0;"><strong>John Doe</strong></p>
        <p style="margin: 0;"><strong>Sales &amp; Marketing Director</strong></p>
        <table cellpadding="0" cellspacing="0" border="0" style="margin: 6px 0;">
          <tbody>
            <tr>
              <td style="padding-right: 6px;"><a href="https://facebook.com/x"><img src="${icon("fb", "red")}" alt="Facebook" width="24" height="24" style="display: block;"></a></td>
              <td style="padding-right: 6px;"><a href="https://x.com/x"><img src="${icon("x", "red")}" alt="X" width="24" height="24" style="display: block;"></a></td>
              <td style="padding-right: 6px;"><a href="https://youtube.com/x"><img src="${icon("yt", "red")}" alt="YouTube" width="24" height="24"></a></td>
              <td style="padding-right: 6px;"><a href="https://linkedin.com/x"><img src="${icon("in", "red")}" alt="LinkedIn" width="24" height="24"></a></td>
              <td><a href="https://instagram.com/x"><img src="${icon("ig", "red")}" alt="Instagram" width="24" height="24"></a></td>
            </tr>
          </tbody>
        </table>
        <p style="margin: 0;"><strong>M:</strong> (800) 555-0299</p>
        <p style="margin: 0;"><strong>P:</strong> (800) 555-0199</p>
        <p style="margin: 0;"><strong>E:</strong> john.doe@my-company.com</p>
        <p style="margin: 0;"><strong>A:</strong> <font color="#555555">My Company, Street, City, Zip Code, Country</font></p>
        <p style="margin: 0;"><a href="https://www.my-company.com" style="color: #1a0dab; font-weight: bold;">www.my-company.com</a></p>
      </td>
      <td valign="top" bgcolor="#1b0b0b" width="140">
        <img src="https://cdn.example.com/banner.gif" alt="Black Friday" width="140" height="210">
      </td>
    </tr>
  </tbody>
</table>`;
